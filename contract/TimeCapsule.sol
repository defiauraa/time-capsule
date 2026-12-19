// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title TimeCapsule
/// @notice Sealed messages on Base, with an optional USDC gift.
///
/// How the lock works
/// - The page encrypts the message (text, picture, voice note) in the browser
///   with a random key, then locks that key with drand timelock encryption to
///   a future drand round. Nobody can read it before that round is published,
///   not the sender and not this contract.
/// - The sealed key and the encrypted content are kept in this contract's
///   events, which are cheap and permanent. Big messages are split into up to
///   MAX_CHUNKS parts, one transaction each. Storage keeps the blocks that hold
///   each part and a hash of the whole, so the page can check nothing was
///   swapped or left out. Parts can only be added by the sender, before the
///   unlock time.
/// - A USDC gift is held by this contract until the unlock time. After that,
///   whoever holds the link can claim it: the link carries a one-off "claim
///   key", and claiming needs a signature from that key naming the wallet that
///   receives the money, so someone copying the transaction can't redirect it.
/// - Read receipts: from the unlock time, whoever holds the link can mark
///   the capsule as opened, signed with the same link key. Claiming a gift
///   marks it opened too. The sender sees when it was opened.
/// - If a gift is still unclaimed a year after unlocking, the sender can take
///   it back. Nobody can edit or delete a capsule.
contract TimeCapsule is ReentrancyGuard {
    using SafeERC20 for IERC20;

    // drand quicknet (chain hash 52db9ba7...e971): a round every 3 seconds
    uint64 public constant DRAND_GENESIS = 1692803367;
    uint64 public constant DRAND_PERIOD = 3;

    uint64 public constant MIN_LOCK = 60;
    uint64 public constant MAX_LOCK = 100 * 365 days;
    uint64 public constant RECLAIM_AFTER = 365 days;
    uint256 public constant MAX_KEY_BYTES = 2000;
    uint256 public constant MAX_CHUNK_BYTES = 110_000;
    uint8 public constant MAX_CHUNKS = 10;

    IERC20 public immutable usdc;

    struct Capsule {
        address creator;
        uint64 createdAt;
        uint64 unlockTime;
        uint64 drandRound;
        address claimSigner; // zero if there is no gift
        uint128 amount; // USDC, 6 decimals
        bool settled; // gift claimed or taken back
        uint8 totalChunks;
        uint8 chunksAdded;
        uint64 openedAt; // when the reader sent a read receipt, 0 if not yet
        bytes32 contentHash; // keccak256(abi.encode(sealedKey, whole payload)), checked by the page
    }

    Capsule[] private _capsules;
    mapping(uint256 => uint64[]) private _chunkBlocks;
    mapping(address => uint256[]) private _sentBy;
    mapping(address => uint256[]) private _claimedBy;

    event CapsuleCreated(
        uint256 indexed id,
        address indexed creator,
        uint64 unlockTime,
        uint64 drandRound,
        uint256 amount,
        uint8 totalChunks,
        bytes sealedKey
    );
    event ChunkAdded(uint256 indexed id, uint8 index, bytes data);
    event Opened(uint256 indexed id, address indexed reader);
    event GiftClaimed(uint256 indexed id, address indexed to, uint256 amount);
    event GiftReclaimed(uint256 indexed id, address indexed to, uint256 amount);

    error UnlockTooSoon();
    error UnlockTooFar();
    error BadSize();
    error NoSuchCapsule();
    error NoGift();
    error StillLocked();
    error AlreadySettled();
    error BadClaimSignature();
    error NotCreator();
    error TooEarlyToReclaim();
    error BadChunks();
    error AllChunksAdded();
    error AlreadyUnlocked();
    error NoLinkKey();
    error AlreadyOpened();

    constructor(IERC20 usdc_) {
        usdc = usdc_;
    }

    function roundTime(uint64 round) public pure returns (uint64) {
        return DRAND_GENESIS + (round - 1) * DRAND_PERIOD;
    }

    /// @notice Seal a capsule with its first part. `amount` USDC (6 decimals)
    ///         is pulled from the sender, who must approve this contract first.
    function create(
        bytes calldata sealedKey,
        bytes calldata firstChunk,
        uint8 totalChunks,
        bytes32 contentHash,
        uint64 drandRound,
        uint128 amount,
        address claimSigner
    ) external nonReentrant returns (uint256 id) {
        if (sealedKey.length == 0 || sealedKey.length > MAX_KEY_BYTES) revert BadSize();
        if (firstChunk.length > MAX_CHUNK_BYTES) revert BadSize();
        if (totalChunks == 0 || totalChunks > MAX_CHUNKS) revert BadChunks();
        if (drandRound == 0) revert UnlockTooSoon();
        uint64 unlockTime = roundTime(drandRound);
        if (unlockTime < uint64(block.timestamp) + MIN_LOCK) revert UnlockTooSoon();
        if (unlockTime > uint64(block.timestamp) + MAX_LOCK) revert UnlockTooFar();
        if (amount > 0 && claimSigner == address(0)) revert NoGift();
        // claimSigner is the link key: it claims the gift and signs read receipts

        id = _capsules.length;
        _capsules.push(
            Capsule({
                creator: msg.sender,
                createdAt: uint64(block.timestamp),
                unlockTime: unlockTime,
                drandRound: drandRound,
                claimSigner: claimSigner,
                amount: amount,
                settled: false,
                totalChunks: totalChunks,
                chunksAdded: 1,
                openedAt: 0,
                contentHash: contentHash
            })
        );
        _chunkBlocks[id].push(uint64(block.number));
        _sentBy[msg.sender].push(id);
        if (amount > 0) usdc.safeTransferFrom(msg.sender, address(this), amount);
        emit CapsuleCreated(id, msg.sender, unlockTime, drandRound, amount, totalChunks, sealedKey);
        emit ChunkAdded(id, 0, firstChunk);
    }

    /// @notice Add the next part of a big message. Sender only, before unlocking.
    function addChunk(uint256 id, bytes calldata data) external {
        Capsule storage c = _capsule(id);
        if (msg.sender != c.creator) revert NotCreator();
        if (block.timestamp >= c.unlockTime) revert AlreadyUnlocked();
        if (c.chunksAdded >= c.totalChunks) revert AllChunksAdded();
        if (data.length > MAX_CHUNK_BYTES) revert BadSize();
        uint8 index = c.chunksAdded;
        c.chunksAdded = index + 1;
        _chunkBlocks[id].push(uint64(block.number));
        emit ChunkAdded(id, index, data);
    }

    /// @notice The blocks whose logs hold each part, in order.
    function chunkBlocks(uint256 id) external view returns (uint64[] memory) {
        _capsule(id);
        return _chunkBlocks[id];
    }

    function get(uint256 id)
        external
        view
        returns (
            address creator,
            uint64 createdAt,
            uint64 unlockTime,
            uint64 drandRound,
            uint256 amount,
            bool settled,
            bool unlocked,
            uint8 totalChunks,
            uint8 chunksAdded,
            uint64 openedAt,
            bytes32 contentHash
        )
    {
        Capsule storage c = _capsule(id);
        return (
            c.creator,
            c.createdAt,
            c.unlockTime,
            c.drandRound,
            c.amount,
            c.settled,
            block.timestamp >= c.unlockTime,
            c.totalChunks,
            c.chunksAdded,
            c.openedAt,
            c.contentHash
        );
    }

    /// @notice Capsules a wallet sealed (already public in the events).
    function sentBy(address who) external view returns (uint256[] memory) {
        return _sentBy[who];
    }

    /// @notice Gifts a wallet claimed (already public in the events).
    function claimedBy(address who) external view returns (uint256[] memory) {
        return _claimedBy[who];
    }

    function count() external view returns (uint256) {
        return _capsules.length;
    }

    /// @notice What the claim key signs (as an Ethereum signed message).
    function claimDigest(uint256 id, address to) public view returns (bytes32) {
        return keccak256(abi.encode(address(this), block.chainid, id, to));
    }

    /// @notice What the link key signs for a read receipt.
    function openDigest(uint256 id, address reader) public view returns (bytes32) {
        return keccak256(abi.encode(address(this), block.chainid, id, reader, "opened"));
    }

    /// @notice Tell the sender the capsule was opened. Needs the link key.
    function markOpened(uint256 id, bytes calldata signature) external {
        Capsule storage c = _capsule(id);
        if (c.claimSigner == address(0)) revert NoLinkKey();
        if (block.timestamp < c.unlockTime) revert StillLocked();
        if (c.openedAt != 0) revert AlreadyOpened();
        bytes32 digest = MessageHashUtils.toEthSignedMessageHash(openDigest(id, msg.sender));
        if (ECDSA.recover(digest, signature) != c.claimSigner) revert BadClaimSignature();
        c.openedAt = uint64(block.timestamp);
        emit Opened(id, msg.sender);
    }

    /// @notice Claim the gift to the caller's wallet, from the unlock time on.
    function claim(uint256 id, bytes calldata signature) external nonReentrant {
        Capsule storage c = _capsule(id);
        if (c.amount == 0) revert NoGift();
        if (block.timestamp < c.unlockTime) revert StillLocked();
        if (c.settled) revert AlreadySettled();
        bytes32 digest = MessageHashUtils.toEthSignedMessageHash(claimDigest(id, msg.sender));
        if (ECDSA.recover(digest, signature) != c.claimSigner) revert BadClaimSignature();
        c.settled = true;
        _claimedBy[msg.sender].push(id);
        if (c.openedAt == 0) {
            c.openedAt = uint64(block.timestamp);
            emit Opened(id, msg.sender);
        }
        usdc.safeTransfer(msg.sender, c.amount);
        emit GiftClaimed(id, msg.sender, c.amount);
    }

    /// @notice The sender takes back a gift nobody claimed within a year of unlocking.
    function reclaim(uint256 id) external nonReentrant {
        Capsule storage c = _capsule(id);
        if (msg.sender != c.creator) revert NotCreator();
        if (c.amount == 0) revert NoGift();
        if (c.settled) revert AlreadySettled();
        if (block.timestamp < uint256(c.unlockTime) + RECLAIM_AFTER) revert TooEarlyToReclaim();
        c.settled = true;
        usdc.safeTransfer(msg.sender, c.amount);
        emit GiftReclaimed(id, msg.sender, c.amount);
    }

    function _capsule(uint256 id) private view returns (Capsule storage) {
        if (id >= _capsules.length) revert NoSuchCapsule();
        return _capsules[id];
    }
}
