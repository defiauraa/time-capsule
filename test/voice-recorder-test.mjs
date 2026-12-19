import { JSDOM, VirtualConsole } from '/home/user/tc/node_modules/jsdom/lib/api.js';
import fs from 'fs';
const dir = process.argv[2]; const sleep = ms => new Promise(r=>setTimeout(r,ms));
const vc = new VirtualConsole(); vc.on('jsdomError', e=>console.log('JSDOM ERR', e.message));
const html = fs.readFileSync(dir+'/index.html','utf8').replace('<script src="vendor.js"></script>',()=>'<script>'+fs.readFileSync(dir+'/vendor.js','utf8')+'</script>');
const dom = new JSDOM(html, { url:'https://example.test/index.html', runScripts:'dangerously', pretendToBeVisual:true, virtualConsole:vc,
  beforeParse(w){ w.fetch = async (u)=>{ if (String(u).includes('drand')) return {ok:true}; throw new Error('x'); }; w.TextEncoder=TextEncoder; w.TextDecoder=TextDecoder; w.scrollTo=()=>{}; w.matchMedia=()=>({matches:true}); w.HTMLElement.prototype.scrollIntoView=function(){}; w.requestAnimationFrame=f=>setTimeout(f,16); w.cancelAnimationFrame=clearTimeout; w.HTMLCanvasElement.prototype.getContext=()=>null; w.URL.createObjectURL=()=>'blob:x'; w.URL.revokeObjectURL=()=>{}; Object.defineProperty(w,'crypto',{value:globalThis.crypto});
    w.navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [{ stop(){} }] }) };
    w.MediaRecorder = class { constructor(){ this.state='inactive'; this.mimeType='audio/mp4'; } static isTypeSupported(t){ return t==='audio/mp4'; } start(){ this.state='recording'; } stop(){ this.state='inactive'; this.ondataavailable({ data: new w.Blob([new Uint8Array(30000)], {type:'audio/mp4'}) }); this.onstop(); } };
  } });
await sleep(800); const d = dom.window.document, T = id => d.getElementById(id).textContent.trim();
d.getElementById('addAudio').click(); await sleep(20);
d.getElementById('vRec').click(); await sleep(1300);
console.log('recording:', d.getElementById('voice').classList.contains('on'), '|', T('vHint'), '| time', T('vTime'));
d.getElementById('vRec').click(); await sleep(50);
console.log('stopped:', T('vHint'), '| playback shown', !d.getElementById('vPlay').hidden, '| use shown', !d.getElementById('vUse').hidden);
d.getElementById('vUse').click(); await sleep(200);
console.log('attached:', d.getElementById('items').textContent.replace(/\s+/g,' ').trim(), '| panel hidden', d.getElementById('voice').hidden, '| toast', T('toast'));
process.exit(0);
