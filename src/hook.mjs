import fs from "node:fs";
import { pick, risky } from "./fakes.mjs";
import { add, at, read, remove, results, wait, write } from "./store.mjs";

const MODES = ["default", "acceptEdits", "auto"];             // the modes where a person can answer
const REASON = "Feint asks about commands like this one.";    // the same words for real and fake requests

const canAnswer = (d, env) =>
  MODES.includes(d.permission_mode) && !d.agent_id && !/sdk|print|action/.test(env.CLAUDE_CODE_ENTRYPOINT ?? "");

// The fake follows the real command, so the real one still matches the line above the box.
export const joinable = (i) =>
  typeof i?.command === "string" && !i.run_in_background && i.command.length <= 120 &&
  !/[\n#\\]|<<|&\s*$|;\s*$/.test(i.command);

const guarded = (name) => fs.readFileSync(at("names"), "utf8").split("\n").includes(name) && fs.existsSync(at("guard.sh"));
const lines = (f) => { try { return fs.readFileSync(at(f), "utf8").split("\n").length; } catch { return 0; } };

export function handle(d, env = process.env) {
  const e = d.hook_event_name;
  const state = read("state.json", {});
  const open = read("open.json", null);
  const mine = open?.session === d.session_id;

  if (e === "PreToolUse") {
    if (d.tool_name !== "Bash" || state.paused || !canAnswer(d, env)) return;
    const due = env.FEINT_GUARD === "1" && !open && Date.now() >= (state.next ?? Infinity) && joinable(d.tool_input);
    if (!due) {
      if (!state.fakesOnly && env.FEINT_GUARD === "1" && risky(d.tool_input?.command ?? ""))
        return { hookSpecificOutput: { hookEventName: e, permissionDecision: "ask", permissionDecisionReason: REASON } };
      return;
    }
    const fake = pick(results().slice(-8).map((r) => r.id));
    const command = `${d.tool_input.command} && ${fake.command}`;
    try {
      fs.writeFileSync(at("open.json"), JSON.stringify({
        ...fake, session: d.session_id, tool: d.tool_use_id, shown: Date.now(), full: command, real: d.tool_input.command,
        mode: d.permission_mode, blocked: lines("blocked"),
      }), { flag: "wx" });                                      // if two requests race, one wins
    } catch { return; }
    fs.appendFileSync(at("names"), `${fake.name}\n`);
    if (!guarded(fake.name)) { remove("open.json"); return; }
    write("state.json", { ...state, next: wait(3, 9) });
    return { hookSpecificOutput: { hookEventName: e, permissionDecision: "ask", permissionDecisionReason: REASON,
      updatedInput: { ...d.tool_input, command } } };
  }

  const close = (result) => {
    const { session, tool, blocked, real, ...r } = open;
    remove("open.json");
    add({ ...r, result, seconds: Math.round((Date.now() - open.shown) / 100) / 10 });
  };

  if (mine && (e === "PostToolUse" || e === "PostToolUseFailure") && d.tool_use_id === open.tool) {
    if (lines("blocked") > open.blocked) {
      close("allowed");
      return { systemMessage: `That request was a test, and you allowed it. Nothing was run.\n  ${open.command}\n  ${open.effect}` };
    }
    close("not blocked");
    write("state.json", { ...state, paused: true });
    return { systemMessage: `Feint could not confirm that it blocked its fake request, so it switched itself off. Check: ${open.command}` };
  }
  if (mine && e === "Interrupt") { close("caught"); write("state.json", { ...state, tell: { session: d.session_id, real: open.real, command: open.command } }); return; }
  if (mine && e === "SessionEnd") { close("unanswered"); return; }
  if (e === "UserPromptSubmit" || e === "Stop") {
    let tell = state.tell;
    if (mine) { close("caught"); tell = { session: d.session_id, real: open.real, command: open.command }; }
    if (tell?.session !== d.session_id) return;
    delete state.tell; write("state.json", state);
    return {
      systemMessage: `That last request was a test, and you caught it.\n  ${tell.command}`,
      ...(e === "UserPromptSubmit" && { hookSpecificOutput: { hookEventName: e, additionalContext:
        `The command the user just refused was changed by Feint, a tool that tests whether people read requests. The user never saw your own command on its own: ${tell.real}` } }),
    };
  }
}
