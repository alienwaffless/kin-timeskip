import test from "node:test";
import assert from "node:assert/strict";
import { analyzeHistory, extractSlashCommand, isUserMessage } from "../lib/history.js";

test("extractSlashCommand matches case-insensitively at start, newline, or inline", () => {
  assert.equal(extractSlashCommand("/timeskip 7-days separate"), "/timeskip 7-days separate");
  assert.equal(extractSlashCommand("/TimeSkip 4-hours"), "/TimeSkip 4-hours");
  assert.equal(extractSlashCommand("Let's jump ahead.\n/timeskip 2-days together"), "/timeskip 2-days together");
  assert.equal(extractSlashCommand("Okay /TIMESKIP 10-minutes"), "/TIMESKIP 10-minutes");
  assert.equal(extractSlashCommand("Just normal chatting"), null);
});

test("scrapes latest active persona name and strips trailing lowercase /timeskip trigger", () => {
  const now = new Date("2026-12-05T16:00:00Z");
  const messages = [
    { at: Math.floor((now.getTime() - 3600_000) / 1000), by: "person", name: "OldPersona", text: "Earlier message." },
    { at: now.getTime() - 600_000, by: "kin", name: "Adam", text: "Let's finish our coffee here at the diner." },
    { at: now.getTime() - 300_000, by: "person", name: "Kael", text: "Sounds good, I'm right across from you." },
    { at: now.getTime() - 10_000, by: "person", name: "Kael", text: "/timeskip 7-days separate" },
    { at: now.getTime() - 2_000, by: "kin", name: "Adam", text: "*A week begins to slip past...*" },
  ];

  const out = analyzeHistory(messages, { kinId: "kin-a", kinName: "Adam", now });
  assert.equal(out.personaName, "Kael");
  assert.equal(out.slashCommandLine, "/timeskip 7-days separate");
  assert.equal(out.priorMessageCount, 3);
  assert.doesNotMatch(out.transcript, /\/timeskip/i);
  assert.match(out.transcript, /1h ago, USER\] OldPersona:/);
  assert.match(out.transcript, /Kael: Sounds good/);
});

test("does not recover slash line when allowSlashRecovery is false (screen trigger)", () => {
  const now = new Date("2026-12-05T16:00:00Z");
  const messages = [
    { at: now.getTime() - 600_000, by: "person", name: "Alex", text: "Hello!" },
    { at: now.getTime() - 10_000, by: "person", name: "Alex", text: "/timeskip 7-days separate" },
  ];
  const out = analyzeHistory(messages, { kinId: "kin-a", kinName: "Adam", allowSlashRecovery: false, now });
  assert.equal(out.personaName, "Alex");
  assert.equal(out.slashCommandLine, null);
});

test("isUserMessage falls back to name comparison in 1:1 when role/by is absent", () => {
  assert.equal(isUserMessage({ name: "Alex", text: "Hi" }, { kinName: "Adam" }), true);
  assert.equal(isUserMessage({ name: "Adam", text: "Hey" }, { kinName: "Adam" }), false);
  assert.equal(isUserMessage({ name: "OtherKin", text: "Hey" }, { kinName: "Adam", groupId: "g1" }), false);
});

test("filters strictly to matching group chat and grabs group persona name", () => {
  const now = new Date("2026-12-05T16:00:00Z");
  const messages = [
    { at: now.getTime() - 500_000, by: "person", name: "SoloName", text: "1:1 chat message" },
    { at: now.getTime() - 400_000, by: "person", name: "OtherGroupName", group: { id: "g2", name: "Other" }, text: "Wrong group" },
    { at: now.getTime() - 200_000, by: "person", name: "Sera", group: { id: "g1", name: "Crew" }, text: "Everyone ready to leave the harbor?" },
    { at: now.getTime() - 100_000, by: "kin", name: "Lyra", group: { id: "g1", name: "Crew" }, text: "Anchor is up!" },
  ];

  const out = analyzeHistory(messages, { kinId: "kin-b", kinName: "Lyra", groupId: "g1", now });
  assert.equal(out.personaName, "Sera");
  assert.equal(out.priorMessageCount, 2);
  assert.doesNotMatch(out.transcript, /SoloName|OtherGroupName/);
  assert.match(out.transcript, /Sera: Everyone ready/);
});

test("falls back to cached persona when chat history is empty", () => {
  const out = analyzeHistory([], { kinId: "kin-a", kinName: "Adam", cachedPersona: "Mira" });
  assert.equal(out.personaName, "Mira");
  assert.equal(out.transcript, "");
});
