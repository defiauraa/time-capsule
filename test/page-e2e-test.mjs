import { JSDOM, VirtualConsole } from '/home/user/tc/node_modules/jsdom/lib/api.js';
import ganache from '/home/user/tc/node_modules/ganache/dist/node/core.js';
import { ethers } from '/home/user/tc/node_modules/ethers/lib.esm/index.js';
import solc from '/home/user/tc/node_modules/solc/index.js';
import fs from 'fs';
const dir = process.argv[2]; const sleep = ms => new Promise(r=>setTimeout(r,ms));
const gp = ganache.provider({logging:{quiet:true},chain:{chainId:84532},miner:{blockGasLimit:60000000},wallet:{totalAccounts:3}});
const prov = new ethers.BrowserProvider(gp);
const accts = await gp.request({method:'eth_accounts'});
// put a mock USDC at the real Base Sepolia USDC address
const NM='/home/user/tc/node_modules/';
const out = JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources:{'M.sol':{content:fs.readFileSync('/home/user/tc/test/MockUSDC.sol','utf8')}},settings:{evmVersion:'paris',outputSelection:{'*':{'*':['abi','evm.deployedBytecode.object']}}}}),{import:p=>({contents:fs.readFileSync(NM+p,'utf8')})}));
const M = out.contracts['M.sol'].MockUSDC; const USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e';
await gp.request({method:'evm_setAccountCode', params:[USDC, '0x'+M.evm.deployedBytecode.object]});
const usdc = new ethers.Contract(USDC, M.abi, await prov.getSigner(0));
await (await usdc.mint(accts[0], 50_000000n)).wait();
console.log('mock usdc balance', (await usdc.balanceOf(accts[0])).toString());
function walletFor(i){ return { request: async ({method, params}) => {
  if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [accts[i]];
  if (method === 'wallet_switchEthereumChain' || method === 'wallet_addEthereumChain') return null;
  if (method === 'eth_sendTransaction') params = [{...params[0], from: accts[i]}];
  return gp.request({method, params}); }, on(){} }; }
async function page(hash, walletIdx, ls){
  const vc = new VirtualConsole(); vc.on('jsdomError', e=>console.log('JSDOM ERR', e.message, (e.detail&&e.detail.stack||'').split('\n').slice(0,2).join(' | ')));
  const html = fs.readFileSync(dir+'/index.html','utf8').replace('<script src="vendor.js"></script>',()=>'<script>'+fs.readFileSync(dir+'/vendor.js','utf8')+'</script>').replace('<script src="motion.js"></script>',()=>'<script>'+fs.readFileSync(dir+'/motion.js','utf8')+'</script>');
  const dom = new JSDOM(html, { url:'https://example.test/index.html'+hash, runScripts:'dangerously', pretendToBeVisual:true, virtualConsole:vc,
    beforeParse(w){
      w.fetch = async (url, opt) => {
        url = String(url.url || url);
        if (url.includes('drand')) { if (url.endsWith('/info')) return { ok:true, status:200 }; throw new Error('drand blocked'); }
        if (url.includes('sepolia.base.org')) { const body = JSON.parse(typeof opt.body === 'string' ? opt.body : new TextDecoder().decode(opt.body)); const one = async b => { try { return {jsonrpc:'2.0', id:b.id, result: await gp.request({method:b.method, params:b.params})}; } catch(e) { return {jsonrpc:'2.0', id:b.id, error:{code:-32000, message:e.message, data:e.data}}; } }; const res = Array.isArray(body) ? await Promise.all(body.map(one)) : await one(body); const txt = JSON.stringify(res); const buf = new TextEncoder().encode(txt); return { ok:true, status:200, statusText:'OK', headers:{ forEach(f){ f('application/json','content-type'); } }, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset+buf.byteLength), json: async () => res }; }
        throw new Error('blocked '+url); };
      w.TextEncoder=TextEncoder; w.TextDecoder=TextDecoder; w.scrollTo=()=>{}; w.matchMedia=()=>({matches:true,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}}); w.HTMLElement.prototype.scrollIntoView=function(){}; w.requestAnimationFrame=f=>setTimeout(f,16); w.HTMLCanvasElement.prototype.getContext=()=>null; w.URL.createObjectURL=()=>'blob:x'; w.URL.revokeObjectURL=()=>{}; Object.defineProperty(w,'crypto',{value:globalThis.crypto});
      if (walletIdx != null) w.ethereum = walletFor(walletIdx);
      for (const [k,v] of Object.entries(ls||{})) w.localStorage.setItem(k,v);
    } });
  await sleep(1200); return dom.window;
}
const T = (d,id) => d.getElementById(id).textContent.replace(/\s+/g,' ').trim();
const until = async (fn, ms=20000) => { const t = Date.now(); while (Date.now()-t < ms) { if (fn()) return true; await sleep(200); } return false; };
// 1. sender: deploy contract via the page, connect, seal with gift + 2-part video
let w = await page('', 0), d = w.document;
console.log('online (no preview note):', d.getElementById('preview').hidden);
d.getElementById('deploy').click(); await sleep(200);
console.log('sheet opened for deploy:', !d.getElementById('sheet').hidden);
d.getElementById('useInjected').click();
await until(() => /Done/.test(T(d,'setupMsg')), 30000); console.log('deploy:', T(d,'setupMsg'));
const contractAddr = w.localStorage.getItem('tc-contract2');
console.log('app opened after connect?', !d.getElementById('app').hidden, '| btn', T(d,'connectBtn'));
d.querySelector('.tabbar button[data-tab="create"]').click(); await sleep(50);
d.getElementById('toName').value='Sam'; d.getElementById('fromName').value='Auraa'; d.getElementById('text').value='Happy birthday!';
const fv = d.getElementById('fileVideo'); Object.defineProperty(fv,'files',{value:[new w.File([new Uint8Array(150000).fill(7)],'clip.mp4',{type:'video/mp4'})],configurable:true}); fv.dispatchEvent(new w.Event('change')); await sleep(300);
d.getElementById('gift').value='5'; d.getElementById('gift').dispatchEvent(new w.Event('input'));
console.log('taps:', T(d,'taps'));
d.querySelector('#chips button[data-s="120"]').click();
d.getElementById('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
await until(() => !d.getElementById('sealedInfo').hidden || /bad/.test(d.getElementById('sealMsg').className), 60000);
console.log('sealed:', !d.getElementById('sealedInfo').hidden, '| msg', T(d,'sealMsg'), '| facts', T(d,'sealedFacts').slice(0,80));
const link = d.getElementById('link').value;
d.getElementById('shareBtn').click(); await sleep(50);
d.getElementById('xHandle').value='@sam_k!'; d.getElementById('xHandle').dispatchEvent(new w.Event('input'));
const href = d.getElementById('xPost').href; const u = new URL(href);
console.log('share sheet:', !d.getElementById('shareSheet').hidden, '| what:', T(d,'shareWhat'));
console.log('post text:', u.searchParams.get('text'), '| post url has key:', /\.[0-9a-f]{64}$/.test(u.searchParams.get('url')), '| host', u.host+u.pathname);
console.log('warn:', T(d,'postWarn').slice(0,60));
d.getElementById('shareClose').click(); console.log('link has gift key:', /#b=0x[0-9a-fA-F]{40}-0\.[0-9a-f]{64}$/.test(link));
console.log('contract usdc', (await usdc.balanceOf(contractAddr)).toString());
d.getElementById('toApp').click(); await until(() => d.querySelectorAll('#sentList .cap').length > 0);
console.log('dashboard sent:', T(d,'sentList').slice(0,120));
d.querySelector('.tabbar button[data-tab="home"]').click(); await sleep(100); console.log('stats:', T(d,'stats'));
const mineLS = w.localStorage.getItem('tc-mine');
// 2. recipient before the day (no wallet)
w = await page(link.slice(link.indexOf('#')), null); d = w.document;
await until(() => /Not yet/.test(T(d,'openTitle')));
console.log('recipient before:', T(d,'openTitle'), '|', T(d,'giftTitle'), '-', T(d,'giftNote'));
// 3. time passes; recipient (wallet 1) opens: seal break fails (no drand here) but gift claim should work
await gp.request({method:'evm_increaseTime', params:[200]}); await gp.request({method:'evm_mine', params:[]});
w = await page(link.slice(link.indexOf('#')), 1); d = w.document;
await sleep(2500);
console.log('recipient on day:', T(d,'openTitle'), '|', T(d,'openWhen'));
d.getElementById('openSeal').click(); await sleep(2500);
console.log('after tapping seal:', T(d,'openMsg').slice(0,70), '| claim btn visible', !d.getElementById('claimBtn').hidden);
d.getElementById('claimBtn').click(); await sleep(400);
if (!d.getElementById('sheet').hidden) { d.getElementById('useInjected').click(); }
await until(() => /sent to|claimed|wrong/i.test(T(d,'giftMsg')), 30000);
console.log('claim:', T(d,'giftMsg'), '| recipient usdc', (await usdc.balanceOf(accts[1])).toString());
const recvLS = w.localStorage.getItem('tc-recv');
// sender sees the read receipt (claiming sends one)
{ const ws = await page('', 0, { 'tc-contract2': contractAddr, 'tc-kind': 'injected', 'tc-mine': mineLS }); const ds = ws.document;
  await until(() => !ds.getElementById('app').hidden && ds.querySelectorAll('#nextList .cap, #sentList .cap').length > 0, 20000);
  ds.querySelector('.tabbar button[data-tab="sent"]').click(); await sleep(300);
  console.log('sender sent tab after claim:', T(ds,'sentList').slice(0,140));
  console.log('sender activity:', T(ds,'activity').slice(0,120)); }
// 4. recipient dashboard
d.getElementById('connectBtn').click(); await sleep(200); if (!d.getElementById('sheet').hidden) d.getElementById('useInjected').click();
await until(() => !d.getElementById('app').hidden); d.querySelector('.tabbar button[data-tab="received"]').click();
await until(() => d.querySelectorAll('#recvList .cap').length > 0);
console.log('recipient received tab:', T(d,'recvList').slice(0,120));
process.exit(0);
