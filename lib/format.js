/** Formats the compact persistent fact sent to `kin tell --key timeskip_latest`. */
export function formatMemoryFact(plan, { duration, personaName, kinName }) {
  const userLabel = personaName || "the user";
  const kinLabel = kinName || "you";
  const modeLabel = plan.effective_mode === "together" ? `together with ${userLabel}` : `separate from ${userLabel}`;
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
export function formatKinResult(plan, { duration, personaName, kinName, groupName }) {
  const userLabel = personaName || "the user";
  const modeTag = plan.effective_mode === "together"
    ? `TOGETHER (with ${userLabel})`
    : `SEPARATE (without ${userLabel})`;

  const lines = [];
  lines.push(`TIMESKIP: ${duration.label} — ${modeTag}${groupName ? ` [${groupName}]` : ""}`);

  if (plan.transition_needed === "part_ways") {
    lines.push(`Required transition: Parted ways first — ${plan.transition_beat}`);
  } else if (plan.transition_needed === "meet_up") {
    lines.push(`Required transition: Met up during the skip — ${plan.transition_beat}`);
  } else {
    const cont = plan.effective_mode === "together"
      ? `Remained together with ${userLabel}`
      : `Remained separate from ${userLabel}`;
    lines.push(`Continuity: ${cont}`);
  }

  if (plan.prior_summary) {
    lines.push(`Prior scene: ${plan.prior_summary}`);
  }

  if (Array.isArray(plan.beats) && plan.beats.length) {
    lines.push(`What happened over ${duration.label}:`);
    plan.beats.forEach((beat, i) => {
      lines.push(`${i + 1}. ${beat}`);
    });
  }

  const loc = plan.after_state?.location || "the current scene";
  const mood = plan.after_state?.mood ? ` | Mood: ${plan.after_state.mood}` : "";
  const statusNow = plan.after_state?.together ? `Together with ${userLabel}` : `Apart from ${userLabel}`;
  lines.push(`Now: ${loc} (${statusNow})${mood}`);

  if (plan.after_state?.present_moment) {
    lines.push(`Landing moment: ${plan.after_state.present_moment}`);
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
    `Reply instruction: Send ONE in-character message${voiceHint} of AT MOST 12 sentences (do not exceed 12 sentences) describing what happened across this ${duration.label} timeskip and landing naturally in the present moment.${transitionReminder}${nameReminder}`
  );

  const out = lines.join("\n");
  return out.length <= 3950 ? out : `${out.slice(0, 3947)}...`;
}
