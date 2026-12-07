/** Formats the compact persistent fact sent to `kin tell --key timeskip_latest`. */
export function formatMemoryFact(plan, { duration, personaName, kinName }) {
  const userLabel = personaName || "the user";
  const kinLabel = kinName || "you";
  const modeLabel = plan.effective_mode === "together" ? `together with ${userLabel}` : `separate from ${userLabel}`;
  if (plan.fallback) {
    const mode = plan.effective_mode === "auto" ? "" : ` (${modeLabel})`;
    return `A timeskip of ${duration.label} just passed${mode}. Use the chat for the details of the new scene.`;
  }
  const parts = [];

  if (plan.memory_fact) {
    parts.push(plan.memory_fact.trim());
  } else {
    parts.push(`A ${duration.label} timeskip just passed (${modeLabel}).`);
    if (plan.transition_beat) parts.push(plan.transition_beat.trim());
    if (plan.beats?.length) parts.push(plan.beats.join(" "));
  }

  const nowStatus = plan.after_state?.together
    ? `${kinLabel} and ${userLabel} are currently together`
    : `${kinLabel} and ${userLabel} are currently apart`;
  const loc = plan.after_state?.location ? ` (${plan.after_state.location})` : "";
  parts.push(`Current state after the ${duration.label} skip: ${nowStatus}${loc}.`);

  const joined = parts.join(" ").replace(/\s+/g, " ").trim();
  return joined.length <= 950 ? joined : `${joined.slice(0, 947)}...`;
}

/**
 * Formats the `kin end` result returned directly to the Kin for its automatic `"reply": true`
 * response (up to 4,000 characters; most important information first, zero status filler).
 */
export function formatKinResult(plan, { duration, personaName, kinName, groupName, note, during, resume }) {
  const userLabel = personaName || "the user";
  const modeTags = {
    auto: "AUTO",
    together: `TOGETHER (with ${userLabel})`,
    separate: `SEPARATE (without ${userLabel})`,
  };

  const lines = [];
  lines.push(`TIMESKIP: ${duration.label} — ${modeTags[plan.effective_mode]}${groupName ? ` [${groupName}]` : ""}`);

  const loc = plan.after_state?.location;
  const mood = plan.after_state?.mood ? ` | Mood: ${plan.after_state.mood}` : "";
  const statusNow = plan.after_state?.together ? `Together with ${userLabel}` : `Apart from ${userLabel}`;
  if (loc) {
    lines.push(`New setting: ${loc} (${statusNow})${mood}.`);
  }
  lines.push(
    "Open the first sentence at the end of the skip, with an action or sensory detail that makes the new physical setting clear.",
    resume ? "Follow the requested opening moment. If its location is unspecified, choose a different concrete place consistent with it." : "If the proposed setting is missing or is another description of the previous place, choose a different concrete place you could reach within the elapsed time."
  );
  if (during) lines.push(`During the skip (elapsed events only): ${during}`);
  if (resume) lines.push(`Next scene begins (open at this moment): ${resume}`);
  if (plan.after_state?.present_moment) {
    lines.push(`Opening action: ${plan.after_state.present_moment}`);
  }

  if (plan.fallback) {
    const modeInstructions = {
      auto: `Use the recent chat and established plans to decide whether you spend the skip together with ${userLabel} or apart.`,
      together: `Spend the skip together with ${userLabel}. If you started apart, briefly show how you met up.`,
      separate: `Spend the skip apart from ${userLabel}. If you started together, briefly show how you parted ways first.`,
    };
    lines.push(modeInstructions[plan.effective_mode], duration.scale.guidance);
    if (note) lines.push(`User note: ${note}`);
  } else if (plan.transition_needed === "part_ways") {
    lines.push(`Required transition: Parted ways first — ${plan.transition_beat}`);
  } else if (plan.transition_needed === "meet_up") {
    lines.push(`Required transition: Met up during the skip — ${plan.transition_beat}`);
  } else {
    const cont = plan.effective_mode === "together"
      ? `Remained together with ${userLabel}`
      : `Remained separate from ${userLabel}`;
    lines.push(`Continuity: ${cont}`);
  }

  if (plan.prior_location) lines.push(`Previous setting: ${plan.prior_location}.`);
  if (plan.prior_summary) lines.push(`Before the skip (background only): ${plan.prior_summary}`);

  if (Array.isArray(plan.beats) && plan.beats.length) {
    lines.push(`What happened over ${duration.label}:`);
    plan.beats.forEach((beat, i) => {
      lines.push(`${i + 1}. ${beat}`);
    });
  }

  const transitionReminder =
    plan.transition_needed === "part_ways"
      ? ` Make sure to briefly include how you and ${userLabel} parted ways first before spending the ${duration.label} apart.`
      : plan.transition_needed === "meet_up"
        ? ` Make sure to briefly include how and where you and ${userLabel} met up during the ${duration.label} skip.`
        : "";

  const nameReminder = personaName
    ? ` Refer to the user as ${personaName} naturally where it fits.`
    : "";

  const voiceHint = kinName ? ` as ${kinName}` : "";
  lines.push(
    `Reply instruction: Send ONE in-character message${voiceHint} of AT MOST 12 sentences. Keep the new setting in the foreground and weave in the important events of the ${duration.label} skip as brief context.${transitionReminder}${nameReminder}`
  );

  const out = lines.join("\n");
  return out.length <= 3950 ? out : `${out.slice(0, 3947)}...`;
}
