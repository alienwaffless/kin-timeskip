import test from "node:test";
import assert from "node:assert/strict";
import { analyzeHistory } from "../lib/history.js";

test("scrapes latest active persona name and strips trailing /TIMESKIP trigger", () => {
  const now = new Date("2026-12-05T16:00:00Z");
  const messages = [
    { at: now.getTime() - 3600_000, by: "person", name: "OldPersona", text: "Earlier message." },
    { at: now.getTime() - 600_000, by: "kin", name: "Adam", text: "Let's finish our coffee here at the diner." },
    { at: now.getTime() - 300_000, by: "person", name: "Kael", text: "Sounds good, I'm right across from you." },
    { at: now.getTime() - 10_000, by: "person", name: "Kael", text: "/TIMESKIP 7-days separate" },
    { at: now.getTime() - 2_000, by: "kin", name: "Adam", text: "*A week begins to slip past...*" },
  ];

  const out = analyzeHistory(messages, { kinId: "kin-a", kinName: "Adam", now });
  assert.equal(out.personaName, "Kael");
  assert.equal(out.slashCommandLine, "/TIMESKIP 7-days separate");
  assert.equal(out.priorMessageCount, 3);
  assert.doesNotMatch(out.transcript, /\/TIMESKIP/);
  assert.match(out.transcript, /Kael: Sounds good/);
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
