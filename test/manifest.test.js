import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");

function walkSchema(node, cb) {
  if (!node || typeof node !== "object") return;
  cb(node);
  for (const val of Object.values(node)) {
    if (Array.isArray(val)) val.forEach((item) => walkSchema(item, cb));
    else if (val && typeof val === "object") walkSchema(val, cb);
  }
}

test("kin.json meets all Kindroid Workshop manifest constraints", () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, "kin.json"), "utf8"));
  assert.equal(manifest.kin, 1);
  assert.ok(manifest.name.length >= 1 && manifest.name.length <= 40);
  assert.ok(manifest.purpose.length >= 1 && manifest.purpose.length <= 200);
  assert.equal(manifest.triggers, undefined, "action-only app should omit triggers");
  assert.match(manifest.run.entry, /^node \S+$/);
  assert.ok(existsSync(join(ROOT, manifest.run.entry.split(" ")[1])));

  for (const screen of manifest.screens ?? []) {
    assert.ok(existsSync(join(ROOT, screen.entry)), `missing screen entry ${screen.entry}`);
  }

  for (const action of manifest.actions ?? []) {
    assert.ok(
      action.description.length >= 1 && action.description.length <= 300,
      `${action.name} description length ${action.description.length} must be 1..300`
    );
    walkSchema(action.input, (obj) => {
      assert.equal("pattern" in obj, false, "JSON Schema must not use pattern");
      assert.equal("format" in obj, false, "JSON Schema must not use format");
      assert.equal("$ref" in obj, false, "JSON Schema must not use $ref");
    });
  }

  // mode must not use a case-sensitive enum so uppercase/mixed-case inputs pass pre-validation
  const timeskipAction = manifest.actions.find((a) => a.name === "timeskip");
  assert.equal(timeskipAction.input.properties.mode.enum, undefined);
  assert.equal(timeskipAction.reply, true);
});

test("screen code avoids unsafe HTML injection and sample data is valid", () => {
  const appJs = readFileSync(join(ROOT, "screen/app.js"), "utf8");
  assert.doesNotMatch(appJs, /\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/);
  assert.doesNotMatch(appJs, /\b(localStorage|sessionStorage|document\.cookie)\b/);

  const sample = JSON.parse(readFileSync(join(ROOT, "sample/timeskips.json"), "utf8"));
  assert.equal(sample.v, 1);
  assert.ok(sample.scopes && Object.keys(sample.scopes).length > 0);
});
