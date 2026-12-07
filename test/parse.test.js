import test from "node:test";
import assert from "node:assert/strict";
import { parseDurationText, parseSlashCommand, resolveTimeskipArgs } from "../lib/parse.js";

test("parses durations case-insensitively across hyphenated, spaced, compact, and worded forms", () => {
  const cases = [
    ["10-minutes", "10 minutes", "minutes"],
    ["10-MINUTES", "10 minutes", "minutes"],
    ["4-Hours", "4 hours", "hours"],
    ["7-DAYS", "7 days", "days"],
    ["2 weeks", "2 weeks", "weeks"],
    ["3-Months", "3 months", "months"],
    ["1-YEAR", "1 year", "years"],
    ["45M", "45 minutes", "minutes"],
    ["OVERNIGHT", "overnight", "hours"],
    ["Half An Hour", "half an hour", "minutes"],
    ["A-DAY", "a day", "days"],
    ["A FEW DAYS", "a few days", "days"],
  ];

  for (const [input, expectedLabel, expectedTier] of cases) {
    const parsed = parseDurationText(input);
    assert.ok(parsed, `should parse ${input}`);
    assert.equal(parsed.label, expectedLabel);
    assert.equal(parsed.scale.tier, expectedTier);
  }
});

test("parses /timeskip slash commands case-insensitively and in either flag order", () => {
  const lower = parseSlashCommand("/timeskip 7-days separate");
  assert.equal(lower.duration.label, "7 days");
  assert.equal(lower.mode, "separate");
  assert.equal(lower.note, "");

  const mixed = parseSlashCommand("/TimeSkip 4-Hours Together at the cabin");
  assert.equal(mixed.duration.label, "4 hours");
  assert.equal(mixed.mode, "together");
  assert.equal(mixed.note, "at the cabin");

  const upper = parseSlashCommand("/TIMESKIP 10-MINUTES");
  assert.equal(upper.duration.label, "10 minutes");
  assert.equal(upper.mode, null);

  const reversed = parseSlashCommand("/timeskip SEPARATE 7-days visiting family");
  assert.equal(reversed.duration.label, "7 days");
  assert.equal(reversed.mode, "separate");
  assert.equal(reversed.note, "visiting family");

  const reversedTogether = parseSlashCommand("/TiMeSkIp together 2-hours");
  assert.equal(reversedTogether.duration.label, "2 hours");
  assert.equal(reversedTogether.mode, "together");
});

test("handles case-insensitive mode inputs, bundled strings, and slash-line recovery", () => {
  const upperMode = resolveTimeskipArgs({ duration: "7-DAYS", mode: "SEPARATE" });
  assert.equal(upperMode.ok, true);
  assert.equal(upperMode.duration.label, "7 days");
  assert.equal(upperMode.mode, "separate");

  const mixedModeWithNote = resolveTimeskipArgs({ duration: "4-hours", mode: "Together at the cafe" });
  assert.equal(mixedModeWithNote.ok, true);
  assert.equal(mixedModeWithNote.mode, "together");
  assert.equal(mixedModeWithNote.note, "at the cafe");

  const bundledReversed = resolveTimeskipArgs({ duration: "separate 7-days" });
  assert.equal(bundledReversed.ok, true);
  assert.equal(bundledReversed.duration.label, "7 days");
  assert.equal(bundledReversed.mode, "separate");

  const recovered = resolveTimeskipArgs({ duration: "4-hours" }, "/timeskip 4-hours together grabbing ramen");
  assert.equal(recovered.ok, true);
  assert.equal(recovered.mode, "together");
  assert.equal(recovered.note, "grabbing ramen");

  const autoDefault = resolveTimeskipArgs({ duration: "10-minutes" });
  assert.equal(autoDefault.ok, true);
  assert.equal(autoDefault.mode, "auto");
});

test("rejects empty and zero durations cleanly", () => {
  assert.equal(resolveTimeskipArgs({ duration: "" }).ok, false);
  assert.equal(resolveTimeskipArgs({ duration: "0-days" }).ok, false);
  assert.equal(resolveTimeskipArgs({ duration: "0 hours" }).ok, false);
});

test("keeps labelled slash context separate without mistaking prose for a mode", () => {
  const split = resolveTimeskipArgs({ duration: "3-days" },
    "/TiMeSkIp 3-days Together DURING: We each had time alone. ReSuMe: A quiet dinner together.");
  assert.equal(split.mode, "together");
  assert.equal(split.note, "");
  assert.equal(split.during, "We each had time alone.");
  assert.equal(split.resume, "A quiet dinner together.");

  const openingOnly = resolveTimeskipArgs({ duration: "3-days Resume: Together on the balcony" });
  assert.equal(openingOnly.mode, "auto");
  assert.equal(openingOnly.during, "");
  assert.equal(openingOnly.resume, "Together on the balcony");
});

test("structured inputs take precedence and remain independently optional", () => {
  const split = resolveTimeskipArgs({ duration: "4-hours", resume: "  At the café.  " },
    "/timeskip 4-hours Resume: At home. During: We packed.");
  assert.equal(split.resume, "At the café.");
  assert.equal(split.during, "We packed.");
  const openingOnly = resolveTimeskipArgs({ duration: "4-hours", resume: "  By the river  " });
  assert.equal(openingOnly.during, "");
  assert.equal(openingOnly.resume, "By the river");
  assert.equal(resolveTimeskipArgs({ duration: "4-hours", note: "a quiet afternoon" }).note, "a quiet afternoon");
});
