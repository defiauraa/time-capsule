import * as esbuild from "esbuild";
import { createRequire } from "module";
const req = createRequire(import.meta.url);
const stubbed = new Set();
const stub = { name:"stub-missing", setup(b){
  b.onResolve({ filter:/^[^./]/ }, async a => {
    if (a.pluginData && a.pluginData.skip) return null;
    const r = await b.resolve(a.path, { resolveDir:a.resolveDir, kind:a.kind, importer:a.importer, pluginData:{ skip:true } });
    if (!r.errors.length) return r;
    stubbed.add(a.path); return { path:a.path, namespace:"stub" }; });
  b.onLoad({ filter:/.*/, namespace:"stub" }, () => ({ contents:"module.exports = new Proxy({}, { get: (t,k) => k === '__esModule' ? true : undefined });", loader:"js" }));
}};
await esbuild.build({ entryPoints:["privy-entry.jsx"], bundle:true, minify:true, format:"iife", platform:"browser", target:"es2020",
  define:{ "process.env.NODE_ENV":'"production"', global:"globalThis" }, outfile:"privy.js", plugins:[stub], logLevel:"error", legalComments:"none" });
console.log("stubbed:", [...stubbed].join(", "));
