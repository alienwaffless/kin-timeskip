import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

test("Timeskip panel submits and clears the two inputs independently", () => {
  const html = readFileSync(new URL("../screen/index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../screen/app.js", import.meta.url), "utf8");
  const elements = new Map([...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => [
    id, { value: "", handlers: {}, addEventListener(type, callback) { this.handlers[type] = callback; } },
  ]));
  const sent = [];
  const handlers = {};
  runInNewContext(js, {
    document: { getElementById: (id) => elements.get(id), querySelectorAll: () => [] },
    window: { addEventListener: (type, handler) => { handlers[type] = handler; } },
    parent: { postMessage: (message) => sent.push(JSON.parse(JSON.stringify(message))) },
    setTimeout: () => 1,
    clearTimeout: () => {},
  });

  elements.get("duration").value = "3-days";
  elements.get("during").value = " Explored downtown ";
  elements.get("resume").value = " On the balcony ";
  elements.get("run-btn").handlers.click();
  assert.deepEqual(sent.at(-1), {
    kin: "action", name: "timeskip",
    input: { duration: "3-days", mode: "auto", during: "Explored downtown", resume: "On the balcony" },
  });

  handlers.message({ data: { kin: "action", name: "timeskip", ok: false } });
  assert.equal(elements.get("during").value, " Explored downtown ");
  assert.equal(elements.get("resume").value, " On the balcony ");

  handlers.message({ data: { kin: "action", name: "timeskip", ok: true } });
  assert.equal(elements.get("during").value, "");
  assert.equal(elements.get("resume").value, "");

  elements.get("resume").value = "At the hotel";
  elements.get("resume").handlers.keydown({ key: "Enter" });
  assert.deepEqual(sent.at(-1).input, { duration: "3-days", mode: "auto", resume: "At the hotel" });
});
