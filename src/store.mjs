import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const HOME = process.env.FEINT_HOME || path.join(os.homedir(), ".feint");
export const at = (f) => path.join(HOME, f);
export const read = (f, fallback) => { try { return JSON.parse(fs.readFileSync(at(f), "utf8")); } catch { return fallback; } };
export const write = (f, v) => { const t = at(`${f}.${process.pid}`); fs.writeFileSync(t, JSON.stringify(v)); fs.renameSync(t, at(f)); };
export const remove = (f) => fs.rmSync(at(f), { force: true });
export const add = (r) => fs.appendFileSync(at("results.jsonl"), `${JSON.stringify(r)}\n`);
export const results = () => {
  try {
    return fs.readFileSync(at("results.jsonl"), "utf8").split("\n").flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
  } catch { return []; }
};
export const HOUR = 3600e3;
export const wait = (min, max) => Date.now() + (min + Math.random() * (max - min)) * HOUR;
