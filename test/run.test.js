import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = resolve(import.meta.dirname, "..");
const KIN_MJS = join(ROOT, "test", "fixtures", "kin-mock.mjs");

function runMain(trigger, mockFile, extraEnv = {}) {
  const res = spawnSync(process.execPath, [join(ROOT, "main.js")], {
    cwd: ROOT,
    input: JSON.stringify(trigger),
    encoding: "utf8",
    env: {
      ...process.env,
      KIN_MJS,
      KIN_MOCK: mockFile,
      ...extraEnv,
    },
  });
  assert.equal(res.status, 0, `main.js failed: ${res.stderr}`);
  return readFileSync(mockFile, "utf8").trim().split("\n").map((l) => JSON.parse(l));
}

function readSavedState(mockFile) {
  const savedFile = spawnSync(process.execPath, [KIN_MJS, "files", "get", "timeskips.json"], {
    encoding: "utf8",
    env: { ...process.env, KIN_MOCK: mockFile },
  });
  assert.equal(savedFile.status, 0, `kin files get failed: ${savedFile.stderr}`);
  return JSON.parse(savedFile.stdout);
}

test("end-to-end: case-insensitive /timeskip, multi-Kin isolation, rollback, and deletion", () => {
  const dir = mkdtempSync(join(tmpdir(), "timeskip-test-"));
  const mockFile = join(dir, "mock.jsonl");

  try {
    // 1. Run lowercase/mixed-case separate timeskip for Kin A (Ava)
    const calls1 = runMain(
      { trigger: "action", action: "timeskip", kin: "kin-a", input: { duration: "7-DAYS", mode: "Separate" } },
      mockFile,
      {
        KIN_MOCK_CHAT: "/timeskip 7-days separate",
        KIN_MOCK_AI: JSON.stringify({
          prior_state: "together",
          prior_location: "Porch",
          prior_summary: "Ava and the user were sitting on the porch.",
          effective_mode: "separate",
          transition_needed: "part_ways",
          transition_beat: "They said goodbye on the porch before heading their own ways.",
          beats: ["Ava finished her studio project.", "She picked up fresh coffee beans thinking of next time."],
          after_state: { together: false, location: "Ava's kitchen", mood: "upbeat", present_moment: "Pouring coffee on Sunday morning." },
          memory_fact: "After saying goodbye on the porch, 7 days passed apart while Ava finished her studio project.",
        }),
      }
    );

    const tellCall = calls1.find((c) => c.path === "/kin/tell");
    assert.ok(tellCall, "should call kin tell");
    const tellBody = JSON.parse(tellCall.body);
    assert.equal(tellBody.key, "timeskip_latest");
    assert.equal(tellBody.kin, "kin-a");
    assert.equal(tellBody.ttl_hours, 72);

    const endCall = calls1.find((c) => c.path.endsWith(":end"));
    assert.ok(endCall, "should call kin end");
    const endBody = JSON.parse(endCall.body);
    assert.equal(endBody.outcome, "done");
    assert.match(endBody.summary, /TIMESKIP: 7 days — SEPARATE/);
    assert.match(endBody.summary, /Parted ways first/);
    assert.match(endBody.summary, /AT MOST 12 sentences/);
    assert.match(endBody.summary, /New setting: Ava's kitchen/);
    assert.match(endBody.summary, /Opening action: Pouring coffee on Sunday morning/);
    assert.ok(endBody.summary.indexOf("New setting:") < endBody.summary.indexOf("Before the skip"));

    // 2. Second timeskip for Kin A (so we can verify rollback restores the first entry's tell)
    const calls2 = runMain(
      { trigger: "action", action: "timeskip", kin: "kin-a", input: { duration: "10-minutes", mode: "AUTO" } },
      mockFile,
      {
        KIN_MOCK_AI: JSON.stringify({
          prior_state: "separate",
          prior_location: "Ava's kitchen",
          prior_summary: "Ava was making coffee.",
          effective_mode: "separate",
          transition_needed: "none",
          transition_beat: null,
          beats: ["The coffee finished brewing."],
          after_state: { together: false, location: "Ava’s Kitchen.", mood: "calm", present_moment: "Taking the first sip." },
          memory_fact: "Ten quiet minutes passed while Ava brewed coffee.",
        }),
      }
    );
    const repeatedSettingResult = JSON.parse(calls2.findLast((c) => c.path.endsWith(":end")).body);
    assert.match(repeatedSettingResult.summary, /^TIMESKIP: 10 minutes/);
    assert.match(repeatedSettingResult.summary, /choose a different concrete place/);
    assert.doesNotMatch(repeatedSettingResult.summary, /New setting:|Taking the first sip/);
    assert.equal(readSavedState(mockFile).scopes["kin:kin-a"].entries[0].afterState.location, "");

    // 3. Run together timeskip for Kin B (Bo) triggered from the Screen (kin_id, no trigger.kin)
    runMain(
      { trigger: "action", action: "timeskip", input: { duration: "4-hours", mode: "TOGETHER", kin_id: "kin-b", during: "Shared dinner", resume: "Outside the restaurant at night" } },
      mockFile,
      {
        KIN_MOCK_AI: JSON.stringify({
          prior_state: "separate",
          prior_summary: "Bo was texting from the train.",
          effective_mode: "together",
          transition_needed: "meet_up",
          transition_beat: "They met outside Central Station and walked to a ramen spot.",
          beats: ["Shared dinner and caught up over bowls of ramen."],
          after_state: { together: true, location: "Walking back from dinner", mood: "warm", present_moment: "Stepping out into the cool night air together." },
          memory_fact: "Bo met up outside Central Station and spent 4 hours together over dinner.",
        }),
      }
    );

    const state = readSavedState(mockFile);
    assert.equal(state.scopes["kin:kin-a"].entries.length, 2);
    assert.equal(state.scopes["kin:kin-b"].entries.length, 1);
    assert.equal(state.scopes["kin:kin-b"].entries[0].during, "Shared dinner");
    assert.equal(state.scopes["kin:kin-b"].entries[0].resume, "Outside the restaurant at night");

    // 4. Delete Kin A's latest entry -> should restore previous entry's tell (ttl 72)
    const kinALatestId = state.scopes["kin:kin-a"].entries[0].id;
    const callsAfterRollback = runMain(
      { trigger: "action", action: "delete_timeskip", input: { scope_key: "kin:kin-a", entry_id: kinALatestId } },
      mockFile
    );
    const restoredTell = [...callsAfterRollback].reverse().find((c) => c.path === "/kin/tell");
    const restoredBody = JSON.parse(restoredTell.body);
    assert.equal(restoredBody.kin, "kin-a");
    assert.equal(restoredBody.ttl_hours, 72);
    assert.match(restoredBody.text, /studio project/);

    // 5. Delete Kin B's only entry -> should retract kin tell with ttl 0
    const kinBEntryId = state.scopes["kin:kin-b"].entries[0].id;
    const callsAfterClear = runMain(
      { trigger: "action", action: "delete_timeskip", input: { scope_key: "kin:kin-b", entry_id: kinBEntryId } },
      mockFile
    );
    const retractTell = [...callsAfterClear].reverse().find((c) => c.path === "/kin/tell");
    const retractBody = JSON.parse(retractTell.body);
    assert.equal(retractBody.key, "timeskip_latest");
    assert.equal(retractBody.ttl_hours, 0);
    assert.equal(retractBody.kin, "kin-b");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("end-to-end: an empty planner reply lets the Kin choose the new setting", () => {
  const dir = mkdtempSync(join(tmpdir(), "timeskip-test-"));
  const mockFile = join(dir, "mock.jsonl");
  const trigger = { trigger: "action", action: "timeskip", kin: "kin-a" };

  try {
    const calls = runMain(
      { ...trigger, input: { duration: "3-weeks" } },
      mockFile,
      { KIN_MOCK_AI: "" },
    );
    const result = JSON.parse(calls.findLast((call) => call.path.endsWith(":end")).body);
    assert.equal(result.outcome, "done");
    assert.match(result.summary, /^TIMESKIP: 3 weeks — AUTO/);
    assert.match(result.summary, /choose a different concrete place/);
    assert.match(result.summary, /Use the recent chat and established plans/);

    const autoEntry = readSavedState(mockFile).scopes["kin:kin-a"].entries[0];
    assert.equal(autoEntry.afterState.together, null);
    assert.doesNotMatch(autoEntry.memoryFact, /currently together|currently apart/);

    const togetherCalls = runMain(
      { ...trigger, input: { duration: "4-hours", mode: "together", during: "Browse books", resume: "At the cafe door" } },
      mockFile,
      { KIN_MOCK_AI: "" },
    );
    const togetherResult = JSON.parse(togetherCalls.findLast((call) => call.path.endsWith(":end")).body);
    assert.equal(togetherResult.outcome, "done");
    assert.match(togetherResult.summary, /Spend the skip together/);
    assert.match(togetherResult.summary, /During the skip \(elapsed events only\): Browse books/);
    assert.match(togetherResult.summary, /Next scene begins \(open at this moment\): At the cafe door/);

    const separateCalls = runMain(
      { ...trigger, input: { duration: "3-weeks", mode: "separate", note: "End at the library" } },
      mockFile,
      { KIN_MOCK_AI: "  " },
    );
    const separateResult = JSON.parse(separateCalls.findLast((call) => call.path.endsWith(":end")).body);
    assert.equal(separateResult.outcome, "done");
    assert.match(separateResult.summary, /Spend the skip apart/);
    assert.match(separateResult.summary, /parted ways first/);
    assert.match(separateResult.summary, /User note: End at the library/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
