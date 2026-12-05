import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = resolve(import.meta.dirname, "..");
const KIN_MJS = resolve(ROOT, "..", "kin.mjs");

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
  const lines = readFileSync(mockFile, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return lines;
}

test("end-to-end: multi-Kin timeskip, persona handling, state isolation, and delete cleanup", () => {
  const dir = mkdtempSync(join(tmpdir(), "timeskip-test-"));
  const mockFile = join(dir, "mock.jsonl");

  try {
    // 1. Run separate timeskip for Kin A (Ava)
    const calls1 = runMain(
      { trigger: "action", action: "timeskip", kin: "kin-a", input: { duration: "7-days", mode: "separate" } },
      mockFile,
      {
        KIN_MOCK_AI: JSON.stringify({
          prior_state: "together",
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

    // 2. Run together timeskip for Kin B (Bo) — separate scope!
    const calls2 = runMain(
      { trigger: "action", action: "timeskip", kin: "kin-b", input: { duration: "4-hours", mode: "together" } },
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

    const savedFile = spawnSync(process.execPath, [KIN_MJS, "files", "get", "timeskips.json"], {
      encoding: "utf8",
      env: { ...process.env, KIN_MOCK: mockFile },
    });
    assert.equal(savedFile.status, 0, `kin files get failed: ${savedFile.stderr}`);
    const state = JSON.parse(savedFile.stdout);
    assert.equal(state.scopes["kin:kin-a"].entries.length, 1);
    assert.equal(state.scopes["kin:kin-b"].entries.length, 1);
    const kinBEntryId = state.scopes["kin:kin-b"].entries[0].id;

    // 3. Delete Kin B's latest entry — should retract kin tell with ttl 0
    const calls3 = runMain(
      { trigger: "action", action: "delete_timeskip", input: { scope_key: "kin:kin-b", entry_id: kinBEntryId } },
      mockFile
    );
    const retractTell = [...calls3].reverse().find((c) => c.path === "/kin/tell");
    const retractBody = JSON.parse(retractTell.body);
    assert.equal(retractBody.key, "timeskip_latest");
    assert.equal(retractBody.ttl_hours, 0);
    assert.equal(retractBody.kin, "kin-b");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
