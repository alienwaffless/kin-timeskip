import test from "node:test";
import assert from "node:assert/strict";
import { buildPlannerMessages, enforcePlanRules, extractJsonObject } from "../lib/planner.js";
import { formatKinResult, formatMemoryFact } from "../lib/format.js";
import { parseDurationText } from "../lib/parse.js";

test("extracts JSON from markdown fences cleanly", () => {
  const parsed = extractJsonObject("Here is the plan:\n```json\n{\"prior_state\":\"together\",\"beats\":[\"a\"]}\n```");
  assert.equal(parsed.prior_state, "together");
});

test("enforces part_ways when prior_state is together and requestedMode is separate", () => {
  const duration = parseDurationText("7-days");
  // Even if model mistakenly omits transition_needed/transition_beat or flips effective_mode:
  const plan = enforcePlanRules(
    {
      prior_state: "together",
      effective_mode: "together",
      transition_needed: "none",
      transition_beat: null,
      beats: ["Work got busy over the week."],
      after_state: { together: true, location: "Adam's flat", mood: "quiet" },
    },
    { requestedMode: "separate", duration, personaName: "Alex", kinName: "Adam" }
  );

  assert.equal(plan.effective_mode, "separate");
  assert.equal(plan.transition_needed, "part_ways");
  assert.equal(plan.after_state.together, false);
  assert.ok(plan.transition_beat && plan.transition_beat.includes("Alex"));

  const text = formatKinResult(plan, { duration, personaName: "Alex", kinName: "Adam" });
  assert.match(text, /SEPARATE \(without Alex\)/);
  assert.match(text, /Parted ways first/);
  assert.match(text, /AT MOST 12 sentences/);
  assert.match(text, /Refer to the user as Alex/);
});

test("enforces meet_up when prior_state is separate and requestedMode is together", () => {
  const duration = parseDurationText("4-hours");
  const plan = enforcePlanRules(
    {
      prior_state: "separate",
      effective_mode: "separate",
      transition_needed: "none",
      transition_beat: "",
      beats: ["They grabbed late dinner and walked by the river."],
      after_state: { together: false, location: "Riverside bench", mood: "relaxed" },
    },
    { requestedMode: "together", duration, personaName: "Kael", kinName: "Lyra" }
  );

  assert.equal(plan.effective_mode, "together");
  assert.equal(plan.transition_needed, "meet_up");
  assert.equal(plan.after_state.together, true);
  assert.ok(plan.transition_beat && plan.transition_beat.includes("Kael"));

  const text = formatKinResult(plan, { duration, personaName: "Kael", kinName: "Lyra" });
  assert.match(text, /TOGETHER \(with Kael\)/);
  assert.match(text, /Met up during the skip/);
  assert.match(text, /AT MOST 12 sentences/);

  const fact = formatMemoryFact(plan, { duration, personaName: "Kael", kinName: "Lyra" });
  assert.match(fact, /Kael/);
  assert.ok(fact.length <= 950);
});

test("planner receives distinct temporal constraints", () => {
  const [system, user] = buildPlannerMessages({
    now: new Date(0), duration: { label: "3 days", scale: { tier: "days" } },
    requestedMode: "together", during: "Explore downtown.", resume: "On the hotel balcony.",
  });
  assert.match(system.content, /Use 'During the skip' for the elapsed beats only/);
  assert.match(system.content, /Use 'Next scene begins' for after_state/);
  assert.match(user.content, /During the skip: Explore downtown\.\nNext scene begins: On the hotel balcony\./);
});
