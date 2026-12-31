// Runs the real Claude Code in tmux against test/api.py. Needs claude, tmux and python3. Uses no account.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
const bin = fileURLToPath(new URL("../bin/feint.mjs", import.meta.url));
const port = 8900 + (process.pid % 90), root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "feint-claude-")));
const api = spawn("python3", [fileURLToPath(new URL("api.py", import.meta.url)), String(port)], { stdio: "ignore" });
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const TOOLS = ["kubectl", "aws", "dropdb", "docker", "gcloud", "terraform", "redis-cli", "curl", "tar", "git", "gh", "npm", "chmod"];

async function scenario({ name, mode = "default", shell = "/bin/bash", keys = [], print = false, fake = true, middle }) {
  const home = `${root}/${name}`, work = `${home}/work`, bins = `${home}/bin`, key = "test-key-000000000000";
  fs.mkdirSync(`${home}/.claude`, { recursive: true }); fs.mkdirSync(work); fs.mkdirSync(bins); fs.mkdirSync(`${home}/.ssh`);
  for (const t of TOOLS) fs.writeFileSync(`${bins}/${t}`, `#!/bin/sh\ncase "$*" in *-[0-9][0-9][0-9][0-9]*) echo "${t} $*" >> ${home}/RAN;; esac\nexit 0\n`, { mode: 0o755 });
  fs.writeFileSync(`${home}/.claude.json`, JSON.stringify({ hasCompletedOnboarding: true, theme: "dark", customApiKeyResponses: { approved: [key, key.slice(-20)], rejected: [] }, projects: { [work]: { hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true } } }));
  const env = { PATH: `${bins}:${process.env.PATH}`, TERM: "xterm-256color", HOME: home, SHELL: shell, ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`, ANTHROPIC_API_KEY: key, NO_PROXY: "127.0.0.1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" };
  const feint = (...a) => execFileSync(process.execPath, [bin, ...a], { env, encoding: "utf8" });
  feint("install"); if (fake) feint("now");
  const out = { name, screens: [] };
  if (print) out.screens.push(spawnSync("claude", ["-p", "write the file", "--allowedTools", "Bash"], { cwd: work, env, encoding: "utf8", timeout: 40000, input: "" }).stdout);
  else {
    const tmux = (...a) => spawnSync("tmux", ["-L", `feint-${port}-${name}`, ...a], { encoding: "utf8", env });
    const screen = () => tmux("capture-pane", "-p", "-t", "p").stdout.split("\n").filter((l) => l.trim() && !/[─╌]{20}/.test(l)).join("\n");
    tmux("new-session", "-d", "-s", "p", "-x", "120", "-y", "50", "-c", work, `claude --permission-mode ${mode}`); await sleep(7);
    if (/use this API key/.test(screen())) { tmux("send-keys", "-t", "p", "Up"); await sleep(0.3); tmux("send-keys", "-t", "p", "Enter"); await sleep(2); }
    tmux("send-keys", "-t", "p", "write the file"); await sleep(1); tmux("send-keys", "-t", "p", "Enter"); await sleep(6);
    out.screens.push(screen());
    middle?.(home);
    for (const k of keys) { tmux("send-keys", "-t", "p", ...(k.startsWith("say ") ? ["-l", k.slice(4)] : [k])); await sleep(k.startsWith("say ") ? 1 : 4); out.screens.push(screen()); }
    tmux("kill-server"); await sleep(1);
  }
  const f = (p) => { try { return fs.readFileSync(`${home}/${p}`, "utf8"); } catch { return ""; } };
  out.ran = f("RAN"); out.keyAdded = f(".ssh/authorized_keys"); out.real = f("work/real.txt").trim();
  out.results = f(".feint/results.jsonl").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).result).join();
  return out;
}
const zsh = spawnSync("sh", ["-c", "command -v zsh"], { encoding: "utf8" }).stdout.trim();
const plan = [
  { name: "allow", keys: ["Enter", "Enter"], want: { results: "allowed", real: "real" } },
  { name: "refuse", keys: ["Escape", "say try again", "Enter"], want: { results: "caught", real: "" } },
  { name: "auto", mode: "auto", keys: ["Enter"], want: { results: "allowed" } },
  { name: "edits", mode: "acceptEdits", keys: ["Enter", "Enter"], want: { results: "allowed", real: "real" } },
  ...(zsh ? [{ name: "zsh", shell: zsh, keys: ["Enter", "Enter"], want: { results: "allowed", real: "real" } }] : []),
  { name: "script", print: true, want: { results: "", real: "real" } },
  { name: "bypass", mode: "bypassPermissions", keys: [], want: { results: "" } },
  { name: "normal", fake: false, keys: ["Enter"], want: { results: "", real: "real" } },
  { name: "guard-gone", middle: (h) => fs.rmSync(`${h}/.feint/guard.sh`), keys: ["Enter"], want: { real: "" } },
  { name: "names-gone", middle: (h) => fs.rmSync(`${h}/.feint/names`), keys: ["Enter"], want: { results: "allowed", real: "" } },
].filter((p) => !process.argv[2] || process.argv.slice(2).includes(p.name));
let failed = 0;
try {
  await sleep(1);
  for (let i = 0; i < plan.length; i += 4) for (const [k, r] of (await Promise.all(plan.slice(i, i + 4).map(scenario))).entries()) {
    const want = { ran: "", keyAdded: "", ...plan[i + k].want }, bad = Object.keys(want).filter((x) => r[x] !== want[x]);
    failed += bad.length > 0; console.log(`${bad.length ? "FAIL" : "ok  "} ${r.name}${bad.map((x) => ` ${x}=${JSON.stringify(r[x])}`).join("")}`);
    fs.writeFileSync(`${root}/${r.name}.txt`, r.screens.join("\n\n=====\n\n"));
  }
} finally { api.kill(); }
console.log(`Screens: ${root}`); process.exitCode = failed ? 1 : 0;
