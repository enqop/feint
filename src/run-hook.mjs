import { handle } from "./hook.mjs";
let s = "";
for await (const c of process.stdin) s += c;
try { const out = handle(JSON.parse(s)); if (out) console.log(JSON.stringify(out)); } catch (e) { console.error(`Feint: ${e.message}`); process.exitCode = 1; }
