import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const [command, arg, filename, ...rest] = process.argv.slice(2);
const log = process.env.KIN_MOCK;
if (!log) throw new Error("Test fixture requires KIN_MOCK");
const args = process.argv.slice(3);
const record = (path, body) => appendFileSync(log, JSON.stringify({ path, body: JSON.stringify(body) }) + "\n");
const flag = (name) => args.includes(name) ? args[args.indexOf(name) + 1] : undefined;

if (command === "files" && filename === "timeskips.json") {
  if (arg === "put") writeFileSync(log + ".state", readFileSync(0, "utf8"));
  else if (arg === "get") {
    try { process.stdout.write(readFileSync(log + ".state", "utf8")); }
    catch (err) {
      if (err.code !== "ENOENT") throw err;
      console.error("404");
      process.exitCode = 1;
    }
  } else throw new Error("Unexpected file command");
} else if (command === "kins") {
  console.log(JSON.stringify([{ id: "kin-a", name: "Ava" }, { id: "kin-b", name: "Bo" }]));
} else if (command === "chat") {
  const text = process.env.KIN_MOCK_CHAT;
  console.log(JSON.stringify(text ? [{ role: "user", text, kin_id: flag("--kin") }] : []));
} else if (command === "tell") {
  record("/kin/tell", { text: arg?.startsWith("--") ? undefined : arg, key: flag("--key"), ttl_hours: Number(flag("--ttl")), kin: flag("--kin"), group: flag("--group") });
} else if (command === "end") {
  record("/action:end", { outcome: arg === "--failed" ? "failed" : "done", summary: arg === "--failed" ? filename : arg });
} else {
  throw new Error("Unexpected Kinroid CLI command: " + [command, arg, filename, ...rest].join(" "));
}
