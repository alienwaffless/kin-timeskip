import test from "node:test";
import assert from "node:assert/strict";
import { parseDurationText, parseSlashCommand, resolveTimeskipArgs } from "../lib/parse.js";

test("parses standard hyphenated, spaced, and compact durations", () => {
  const cases = [
    ["10-minutes", "10 minutes", "minutes"],
    ["4-hours", "4 hours", "hours"],
    ["7-days", "7 days", "days"],
    ["2 weeks", "2 weeks", "weeks"],
    ["3-months", "3 months", "months"],
    ["1-year", "1 year", "years"],
    ["45m", "45 minutes", "minutes"],
    ["overnight", "overnight", "hours"],
    ["half an hour", "half an hour", "minutes"],
    ["a few days", "a few days", "days"],
  ];

  for (const [input, expectedLabel, expectedTier] of cases) {
    const parsed = parseDurationText(input);
    assert.ok(parsed, `should parse ${input}`);
    assert.equal(parsed.label, expectedLabel);
    assert.equal(parsed.scale.tier, expectedTier);
  }
});

test("parses slash commands with optional mode and note", () => {
  const a = parseSlashCommand("/TIMESKIP 7-days separate");
  assert.equal(a.duration.label, "7 days");
  assert.equal(a.mode, "separate");
  assert.equal(a.note, "");

  const b = parseSlashCommand("/timeskip 4-hours together at the cabin");
  assert.equal(b.duration.label, "4 hours");
  assert.equal(b.mode, "together");
  assert.equal(b.note, "at the cabin");

  const c = parseSlashCommand("/TIMESKIP 10-minutes");
  assert.equal(c.duration.label, "10 minutes");
  assert.equal(c.mode, null);
});

test("extracts mode bundled inside duration or recovered from slash line", () => {
  const bundled = resolveTimeskipArgs({ duration: "7-days separate" });
  assert.equal(bundled.ok, true);
  assert.equal(bundled.duration.label, "7 days");
  assert.equal(bundled.mode, "separate");

  const recovered = resolveTimeskipArgs({ duration: "4-hours" }, "/TIMESKIP 4-hours together grabbing ramen");
  assert.equal(recovered.ok, true);
  assert.equal(recovered.mode, "together");
  assert.equal(recovered.note, "grabbing ramen");

  const autoDefault = resolveTimeskipArgs({ duration: "10-minutes" });
  assert.equal(autoDefault.ok, true);
  assert.equal(autoDefault.mode, "auto");
});

test("rejects empty duration cleanly", () => {
  const bad = resolveTimeskipArgs({ duration: "" });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /duration/i);
});
