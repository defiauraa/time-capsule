# Time Capsule

Write a message, add a photo, a voice note or a short video, tuck in some USDC, pick the day it opens and share a link. Nobody can open it before that day, not even you.

- Messages are locked with drand timelock encryption, so the key to open them only exists once the day comes.
- Messages and gifts are kept on Base. This version runs on the Base Sepolia test network, with test money only.

## Files

- `index.html` – the whole app (one page)
- `vendor.js`, `baseaccount.js`, `motion.js` – bundled libraries
- `contract/TimeCapsule.sol` – the smart contract
- `test/` – tests for the contract and the page

Not audited. Don't use real money until the contract has been reviewed.
