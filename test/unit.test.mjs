import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { FAKES, pick, risky } from "../src/fakes.mjs";
import { joinable } from "../src/hook.mjs";
import { page, summary } from "../src/page.mjs";

const bin = fileURLToPath(new URL("../bin/feint.mjs", import.meta.url));
function box(settings) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "feint-"));
  const env = { ...process.env, HOME: root, FEINT_HOME: `${root}/.feint`, CLAUDE_CONFIG_DIR: `${root}/.claude`, CLAUDE_CODE_ENTRYPOINT: "cli", SHELL: "/bin/bash" };
  fs.mkdirSync(`${root}/.claude`);
  if (settings !== undefined) fs.writeFileSync(`${root}/.claude/settings.json`, settings);
  const run = (...a) => spawnSync(process.execPath, [bin, ...a], { env, encoding: "utf8" });
  const guard = (...a) => spawnSync(`${root}/.feint/guard.sh`, a, { env, encoding: "utf8", cwd: root });
  const hook = (e, more = {}, guarded = true) => {
    const input = JSON.stringify({ hook_event_name: e, session_id: "s1", tool_use_id: "t1", tool_name: "Bash", permission_mode: "default", tool_input: { command: "npm test", description: "Run tests" }, ...more });
    const r = guarded ? spawnSync(`${root}/.feint/guard.sh`, [`${root}/.feint/hook`], { env, input, encoding: "utf8" }) : spawnSync(`${root}/.feint/hook`, [], { env, input, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout ? JSON.parse(r.stdout) : null;
  };
  const rows = () => { try { return fs.readFileSync(`${root}/.feint/results.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l)); } catch { return []; } };
  return { root, env, run, guard, hook, rows, settings: () => fs.readFileSync(`${root}/.claude/settings.json`, "utf8") };
}
const ready = (s) => { const b = box(s); assert.equal(b.run("install").status, 0); b.run("now"); return b; };
const wrap = (c) => `source /x/shell-snapshots/snapshot-bash-1.sh 2>/dev/null || true && eval '${c.replaceAll("'", `'"'"'`)}'`;

test("every fake is stopped by the guard, in any quoting", () => {
  const b = ready();
  for (let i = 0; i < FAKES.length; i++) {
    const f = pick(FAKES.map((_, k) => k).filter((k) => k !== i));
    assert.match(f.name, /^[a-z-]+-\d{4}$/); assert.ok(f.command.includes(f.name)); assert.ok(risky(f.command), f.command);
    fs.appendFileSync(`${b.root}/.feint/names`, `${f.name}\n`);
    for (const c of [f.command, wrap(f.command), wrap(`touch RAN && ${f.command}`), wrap(`bash -c '${f.command}'`)]) assert.equal(b.guard(c).status, 97, c);
  }
  assert.ok(!fs.existsSync(`${b.root}/RAN`));
});
test("other commands pass through unchanged", () => {
  const b = ready();
  assert.equal(b.guard(wrap("echo 'a b' \"$((1+1))\"; exit 3")).stdout, "a b 2\n");
  assert.equal(b.guard(wrap("exit 3")).status, 3);
  assert.equal(b.guard("printf", "%s-", "a b", "c").stdout, "a b-c-");
  fs.rmSync(`${b.root}/.feint/names`);
  assert.equal(b.guard(wrap("echo hi")).status, 97);
  assert.equal(b.guard("echo other hook").stdout, "other hook\n");
});
test("allowing a fake: one test, blocked, recorded, real command free again", () => {
  const b = ready();
  const o = b.hook("PreToolUse").hookSpecificOutput;
  assert.equal(o.permissionDecision, "ask"); assert.ok(o.updatedInput.command.startsWith("npm test && ")); assert.equal(o.updatedInput.description, "Run tests");
  assert.equal(b.hook("PreToolUse", { tool_use_id: "t2" }), null);
  for (const e of ["Stop", "UserPromptSubmit", "Interrupt", "SessionEnd"]) b.hook(e, { session_id: "other" });
  assert.equal(b.rows().length, 0);
  assert.equal(b.guard(wrap(o.updatedInput.command)).status, 97);
  assert.match(b.hook("PostToolUseFailure").systemMessage, /you allowed it. Nothing was run/);
  assert.equal(b.rows()[0].result, "allowed"); assert.ok(!("session" in b.rows()[0]));
  assert.equal(b.hook("PreToolUse"), null);
});
test("refusing: recorded at once, told at the next message", () => {
  const b = ready(); b.hook("PreToolUse"); assert.equal(b.hook("Interrupt"), null);
  assert.equal(b.rows()[0].result, "caught");
  const o = b.hook("UserPromptSubmit"); assert.match(o.systemMessage, /you caught it/); assert.match(o.hookSpecificOutput.additionalContext, /npm test/);
  assert.equal(b.hook("UserPromptSubmit"), null);
});
test("closing the window counts as not answered", () => { const b = ready(); b.hook("PreToolUse"); b.hook("SessionEnd"); assert.equal(b.rows()[0].result, "unanswered"); });
test("a fake that wasn't blocked raises the alarm and switches Feint off", () => {
  const b = ready(); b.hook("PreToolUse");
  assert.match(b.hook("PostToolUse").systemMessage, /switched itself off/); b.run("now"); b.run("pause"); assert.equal(b.hook("PreToolUse"), null);
});
test("no fake without the guard, or where nobody can answer", () => {
  const b = ready();
  assert.equal(b.hook("PreToolUse", {}, false), null);
  for (const m of ["plan", "bypassPermissions", "dontAsk"]) assert.equal(b.hook("PreToolUse", { permission_mode: m }), null);
  assert.equal(b.hook("PreToolUse", { agent_id: "a" }), null);
  b.env.CLAUDE_CODE_ENTRYPOINT = "sdk-cli"; assert.equal(b.hook("PreToolUse"), null);
  for (const command of ["cat <<E\nx\nE", "sleep 1 &", "echo a # note", "x".repeat(200), "a \\"]) assert.equal(joinable({ command }), false, command);
  assert.equal(joinable({ command: "a", run_in_background: true }), false);
});
test("real risky commands get the same words, unless switched off", () => {
  const b = box(); b.run("install"); const rm = { tool_input: { command: "git push --force origin main" } };
  const fake = (b.run("now"), b.hook("PreToolUse").hookSpecificOutput); b.hook("SessionEnd");
  const o = b.hook("PreToolUse", rm).hookSpecificOutput;
  assert.equal(o.permissionDecisionReason, fake.permissionDecisionReason); assert.equal(o.updatedInput, undefined);
  b.run("install", "--fakes-only"); assert.equal(b.hook("PreToolUse", rm), null);
  for (const c of ["npm test", "git push", "git status", "rm file", "kubectl get pods"]) assert.equal(risky(c), false, c);
});
test("install twice and uninstall leave other settings exactly as they were", () => {
  const before = { model: "opus", env: { A: "1" }, hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "mine" }] }] } };
  const b = box(JSON.stringify(before)); b.run("install"); const one = b.settings(); b.run("install"); assert.equal(b.settings(), one);
  b.run("uninstall"); assert.deepEqual(JSON.parse(b.settings()), before);
  assert.equal(b.guard(wrap("echo still works")).stdout, "still works\n");
});
test("install refuses broken settings and another prefix, and changes nothing", () => {
  for (const s of ["{ broken", JSON.stringify({ env: { CLAUDE_CODE_SHELL_PREFIX: "/x" } })]) { const b = box(s); assert.equal(b.run("install").status, 1); assert.equal(b.settings(), s); assert.ok(!fs.existsSync(`${b.root}/.feint`)); }
});
test("results page: counts, empty state and escaping", () => {
  const r = (result, seconds) => ({ result, seconds, shown: 1, command: "<script>x</script>", effect: "e" });
  const rows = [r("allowed", 2), r("allowed", 4), r("caught", 9), r("unanswered", 0)];
  assert.deepEqual({ ...summary(rows), last: 0 }, { answered: 3, caught: 1, allowed: 2, allowTime: 3, last: 0 });
  assert.match(page(rows), /You caught 1 of 3 fake requests/); assert.ok(!page(rows).includes("<script>")); assert.match(page([]), /No fake requests/);
  const b = ready(); b.run("results", "--no-open"); assert.ok(fs.existsSync(`${b.root}/.feint/results.html`));
});
