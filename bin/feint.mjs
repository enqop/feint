#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { page } from "../src/page.mjs";
import { HOME, at, read, results, wait, write } from "../src/store.mjs";

const EVENTS = ["PreToolUse", "PostToolUse", "PostToolUseFailure", "UserPromptSubmit", "Stop", "Interrupt", "SessionEnd"];
const settingsFile = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "settings.json");
const quote = (s) => `'${s.replaceAll("'", `'\\''`)}'`;
const hookCommand = quote(at("hook"));
const me = at("feint").replace(os.homedir() + "/", "~/");
const fail = (m) => { console.error(m); process.exit(1); };

function settings() {
  if (!fs.existsSync(settingsFile)) return {};
  try { return JSON.parse(fs.readFileSync(settingsFile, "utf8")); }
  catch { fail(`${settingsFile} isn't valid JSON, so nothing was changed. Fix it and try again.`); }
}
function save(s) {
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  fs.writeFileSync(settingsFile, `${JSON.stringify(s, null, 2)}\n`);
}
function strip(s) {
  for (const e of Object.keys(s.hooks ?? {})) {
    s.hooks[e] = s.hooks[e].map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => h.command !== hookCommand) })).filter((g) => g.hooks.length);
    if (!s.hooks[e].length) delete s.hooks[e];
  }
  if (s.hooks && !Object.keys(s.hooks).length) delete s.hooks;
  if (s.env?.CLAUDE_CODE_SHELL_PREFIX === at("guard.sh")) { delete s.env.CLAUDE_CODE_SHELL_PREFIX; if (!Object.keys(s.env).length) delete s.env; }
  return s;
}
const needInstall = () => { if (!fs.existsSync(at("state.json"))) fail("Feint isn't installed yet. Run: feint install"); };

const commands = {
  install(args) {
    if (process.platform === "win32") fail("Feint works on macOS and Linux only for now.");
    if (/[^\w./@+-]/.test(HOME)) fail(`Feint can't use a folder with spaces or special characters in its path: ${HOME}`);
    const s = settings();
    const other = s.env?.CLAUDE_CODE_SHELL_PREFIX;
    if (other && other !== at("guard.sh")) fail(`Claude Code already uses another shell prefix (${other}). Feint needs that place for its safety block, so nothing was changed.`);
    fs.mkdirSync(HOME, { recursive: true, mode: 0o700 });
    const src = fileURLToPath(new URL("../src/", import.meta.url));
    if (path.resolve(src) !== path.resolve(at("app/src"))) {
      fs.cpSync(src, at("app/src"), { recursive: true });
      fs.cpSync(fileURLToPath(new URL("../bin/", import.meta.url)), at("app/bin"), { recursive: true });
      fs.writeFileSync(at("app/package.json"), '{"type":"module"}\n');
    }
    fs.copyFileSync(at("app/src/guard.sh"), at("guard.sh"));
    fs.writeFileSync(at("hook"), `#!/bin/sh\nexport FEINT_HOME=${quote(HOME)}\nexec ${quote(process.execPath)} ${quote(at("app/src/run-hook.mjs"))}\n`);
    fs.writeFileSync(at("feint"), `#!/bin/sh\nexport FEINT_HOME=${quote(HOME)}\nexec ${quote(process.execPath)} ${quote(at("app/bin/feint.mjs"))} "$@"\n`);
    fs.chmodSync(at("feint"), 0o755); fs.chmodSync(at("guard.sh"), 0o755); fs.chmodSync(at("hook"), 0o755);
    fs.appendFileSync(at("names"), "");
    const old = read("state.json", {});
    write("state.json", { ...old, paused: false, fakesOnly: args.includes("--fakes-only"), next: old.next ?? wait(1, 4) });
    if (fs.existsSync(settingsFile) && !fs.existsSync(at("settings-before.json"))) fs.copyFileSync(settingsFile, at("settings-before.json"));
    strip(s);
    s.env = { ...s.env, CLAUDE_CODE_SHELL_PREFIX: at("guard.sh") };
    s.hooks ??= {};
    for (const e of EVENTS) (s.hooks[e] ??= []).push({ ...(e.includes("ToolUse") && { matcher: "Bash" }), hooks: [{ type: "command", command: hookCommand, timeout: 10 }] });
    save(s);
    console.log(`Feint is on. Restart Claude Code to start.

About one or two fake requests a day will appear. They can't run.
Try one now:       ${me} now
See your results:  ${me} results
Remove it:         ${me} uninstall`);
  },
  uninstall() {
    save(strip(settings()));
    if (fs.existsSync(at("state.json"))) write("state.json", { ...read("state.json", {}), paused: true });
    fs.rmSync(at("settings-before.json"), { force: true });
    console.log(`Feint is off, and Claude Code's settings are clean.
Restart any open Claude Code window. After that you can delete ${HOME}, which still holds your results.`);
  },
  now() { needInstall(); write("state.json", { ...read("state.json", {}), next: 0, paused: false }); console.log("The next short shell command Claude asks for will carry a fake request."); },
  pause() { needInstall(); write("state.json", { ...read("state.json", {}), paused: true }); console.log("Paused. Start again with: " + me + " resume"); },
  resume() { needInstall(); write("state.json", { ...read("state.json", {}), paused: false }); console.log("Feint is on again."); },
  results(args) {
    needInstall();
    fs.writeFileSync(at("results.html"), page(results()));
    console.log(at("results.html"));
    if (!args.includes("--no-open")) spawn(process.platform === "darwin" ? "open" : "xdg-open", [at("results.html")], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  },
};
const [name, ...args] = process.argv.slice(2);
if (Object.hasOwn(commands, name ?? "")) commands[name](args);
else { console.log("Feint slips fake risky requests into Claude Code, to see whether you still read before you allow.\n\nCommands: install, now, results, pause, resume, uninstall"); process.exitCode = name && name !== "help" && name !== "--help" ? 1 : 0; }
