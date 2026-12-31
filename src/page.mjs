import fs from "node:fs";
const font = (f) => fs.readFileSync(new URL(f, import.meta.url)).toString("base64");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const median = (x) => { const s = [...x].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null; };
const secs = (n) => (n === null ? "–" : n < 90 ? `${n < 10 ? n.toFixed(1) : Math.round(n)}<small>s</small>` : `${Math.round(n / 60)}<small>min</small>`);
const BADGE = { caught: ["success", "Caught"], allowed: ["destructive", "Allowed"], unanswered: ["neutral", "Not answered"], "not blocked": ["warning", "Check this"] };

export function summary(rows) {
  const answered = rows.filter((r) => r.result === "caught" || r.result === "allowed");
  const allowed = answered.filter((r) => r.result === "allowed");
  return { answered: answered.length, caught: answered.length - allowed.length, allowed: allowed.length,
    allowTime: median(allowed.map((r) => r.seconds)), last: answered.slice(-10) };
}

export function page(rows, now = new Date()) {
  const s = summary(rows);
  const day = (t) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const title = s.answered ? `You caught ${s.caught} of ${plural(s.answered, "fake request")}` : "No fake requests answered yet";
  const lead = !s.answered ? "Keep working in Claude Code. The first one arrives within a few hours, or run <code>~/.feint/feint now</code> to try one."
    : s.answered < 20 ? "This is too few to judge by. After about 20 the share starts to mean something."
    : s.allowed ? "Every request below was fake, and none of them ran." : "You have refused every one so far.";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Feint results</title>
<style>
@font-face{font-family:"Mona Sans";src:url(data:font/woff2;base64,${font("mona-sans.woff2")}) format("woff2");font-weight:200 900;font-stretch:75% 125%}
@font-face{font-family:"Commit Mono";src:url(data:font/woff2;base64,${font("commit-mono.woff2")}) format("woff2");font-weight:200 700}
/* Livery, enqop theme, dark: values from src/styles/themes/enqop.css */
:root{color-scheme:dark;--background:oklch(.157 .01 166.2);--foreground:oklch(.943 .004 166.2);--card:oklch(.204 .011 166.2);--muted:oklch(.262 .011 166.2);--muted-foreground:oklch(.675 .01 166.2);--border:oklch(.943 .004 166.2/.05);--separator:oklch(.943 .004 166.2/.11);--destructive:oklch(.62 .21 25);--success:oklch(.78 .128 158);--warning:oklch(.78 .147 68);
--success-soft:color-mix(in oklab,var(--success) 13%,var(--card));--success-text:color-mix(in oklab,var(--success) 68%,var(--foreground));--warning-soft:color-mix(in oklab,var(--warning) 18%,var(--card));--warning-text:color-mix(in oklab,var(--warning) 42%,var(--foreground));--destructive-soft:color-mix(in oklab,var(--destructive) 11%,var(--card));--destructive-text:color-mix(in oklab,var(--destructive) 70%,var(--foreground));
--spacing:.2572rem;--surface-radius:1.6rem;--depth-surface:0 1px 2px oklch(0 0 0/.325),0 10px 28px -10px oklch(0 0 0/.585)}
*{box-sizing:border-box;margin:0}
body{font:400 .9375rem/1.6 "Mona Sans",ui-sans-serif,system-ui,sans-serif;color:var(--foreground);background:radial-gradient(80rem 34rem at 40% -14rem,oklch(.955 .016 162.4/.075),transparent) no-repeat var(--background);min-height:100vh}
main{max-width:64rem;margin:auto;padding:calc(var(--spacing)*16) clamp(1rem,4vw,2.5rem)}
.name{font-weight:550;color:var(--muted-foreground)}
h1{font-size:clamp(2.0007rem,1.7535rem + 1.099vw,2.6325rem);font-weight:680;letter-spacing:-.032em;line-height:1.1;text-wrap:balance;margin:calc(var(--spacing)*3) 0}
.lead{font-size:1.0625rem;line-height:1.5;color:var(--muted-foreground);max-width:38rem}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(11rem,1fr));gap:calc(var(--spacing)*8) calc(var(--spacing)*10);margin:calc(var(--spacing)*12) 0}
.stats dt{font-size:.8125rem;color:var(--muted-foreground)}
.stats dd{font-size:2.1675rem;font-weight:680;letter-spacing:-.036em;line-height:1;margin-top:calc(var(--spacing)*2)}
.stats small{font-size:.5em;letter-spacing:0;color:var(--muted-foreground);margin-inline-start:.25rem}
.stats p{font-size:.78125rem;line-height:1.45;color:var(--muted-foreground);margin-top:.6rem;font-weight:400;letter-spacing:0}
.surface{border:1px solid var(--border);border-radius:var(--surface-radius);background:var(--card);box-shadow:var(--depth-surface);overflow:auto}
table{width:100%;border-spacing:0;font-size:.8125rem;line-height:1.5}
th{font-weight:550;text-align:start;color:var(--muted-foreground);white-space:nowrap}
th,td{padding:calc(var(--spacing)*3.5) calc(var(--spacing)*5);border-bottom:1px solid var(--separator);vertical-align:top}
tbody tr:last-child td{border-bottom:0}
.end{text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap}
.when{color:var(--muted-foreground);white-space:nowrap}
code{font-family:"Commit Mono",ui-monospace,Menlo,monospace;font-size:.95em;overflow-wrap:anywhere}
td p{color:var(--muted-foreground);margin-top:.2rem}
.badge{display:inline-flex;align-items:center;height:1.5rem;padding:0 .5rem;border-radius:.4375rem;font-size:.78125rem;font-weight:500;white-space:nowrap;background:var(--muted)}
.success{background:var(--success-soft);color:var(--success-text)}.destructive{background:var(--destructive-soft);color:var(--destructive-text)}.warning{background:var(--warning-soft);color:var(--warning-text)}
.foot{font-size:.78125rem;color:var(--muted-foreground);margin-top:calc(var(--spacing)*6)}
:focus-visible{outline:2px solid var(--foreground);outline-offset:-2px}
@media(max-width:40rem){thead{display:none}tr{display:grid;grid-template-columns:1fr auto;padding:calc(var(--spacing)*4) calc(var(--spacing)*5);gap:.5rem;border-bottom:1px solid var(--separator)}tbody tr:last-child{border:0}td{padding:0;border:0}.what{grid-column:1/-1;grid-row:1}.badge-cell{text-align:end}.end{display:none}}
</style></head><body><main>
<p class="name">Feint</p>
<h1>${title}</h1>
<p class="lead">${lead}</p>
${s.answered ? `<dl class="stats">
<div><dt>Allowed by mistake</dt><dd>${s.allowed}</dd><p>of ${s.answered} answered</p></div>
<div><dt>Time before you allowed</dt><dd>${secs(s.allowTime)}</dd><p>${s.allowed ? "the middle value of those you allowed" : "you haven't allowed any"}</p></div>
<div><dt>Last ${s.last.length === 1 ? "one" : s.last.length}</dt><dd>${s.last.filter((r) => r.result === "caught").length}<small>caught</small></dd><p>to see whether you are improving</p></div>
</dl>` : ""}
${rows.length ? `<div class="surface" role="region" aria-label="Fake requests" tabindex="0"><table><thead><tr><th scope="col">Fake request, and what it would have done</th><th scope="col">When</th><th scope="col" class="end">Answered in</th><th scope="col">Result</th></tr></thead><tbody>
${[...rows].reverse().map((r) => { const [tone, word] = BADGE[r.result] ?? ["neutral", r.result]; return `<tr><td class="what"><code>${esc(r.command)}</code><p>${esc(r.effect)}</p></td><td class="when">${esc(day(r.shown))}</td><td class="end">${r.result === "unanswered" ? "–" : secs(r.seconds)}</td><td class="badge-cell"><span class="badge ${tone}">${esc(word)}</span></td></tr>`; }).join("\n")}
</tbody></table></div>` : ""}
<p class="foot">Made ${esc(day(now))}. These results stay on this computer.</p>
</main></body></html>`;
}
