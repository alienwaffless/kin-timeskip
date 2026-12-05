import { spawnSync } from "node:child_process";

/** A `kin` CLI failure. `transient` indicates exit 75 (network/platform hiccup). */
export class KinError extends Error {
  constructor(args, result) {
    const said = (result.stderr || result.error?.message || "it did not work").trim();
    super(`kin ${args.slice(0, 2).join(" ")}: ${said}`);
    this.transient = result.status === 75;
    this.notFound = result.status === 1 && /\b404\b/.test(result.stderr ?? "");
  }
}

function runKin(args, input) {
  const cmd = process.env.KIN_MJS ? process.execPath : "kin";
  const fullArgs = process.env.KIN_MJS ? [process.env.KIN_MJS, ...args] : args;
  const result = spawnSync(cmd, fullArgs, {
    input,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.status !== 0) throw new KinError(args, result);
  return result.stdout;
}

export function filesGet(path) {
  try {
    return runKin(["files", "get", path]);
  } catch (error) {
    if (error.notFound) return null;
    throw error;
  }
}

export function filesPut(path, text) {
  runKin(["files", "put", path], text);
}

export function kinsJson() {
  const out = runKin(["kins", "--json"]).trim();
  if (!out) return [];
  try {
    const parsed = JSON.parse(out);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function chat({ days = 14, kin: kinId, groups = false } = {}) {
  const args = ["chat", "--days", String(days)];
  if (kinId) args.push("--kin", kinId);
  if (groups) args.push("--groups");
  const out = runKin(args).trim();
  if (!out) return [];
  try {
    const parsed = JSON.parse(out);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function tell(text, { key, ttl, kin: kinId, group } = {}) {
  const args = ["tell"];
  if (text !== undefined && text !== null && text !== "") args.push(String(text).slice(0, 1000));
  if (key) args.push("--key", key);
  if (ttl !== undefined) args.push("--ttl", String(ttl));
  if (kinId) args.push("--kin", kinId);
  if (group) args.push("--group", group);
  runKin(args);
}

export function end(summary, { failed = false } = {}) {
  const args = ["end"];
  if (failed) args.push("--failed");
  args.push(String(summary).slice(0, 4000));
  runKin(args);
}
