/** Extracts a JSON object from raw model output (handles optional markdown fences). */
export function extractJsonObject(text) {
  const raw = String(text ?? "").trim();
  if (!raw) throw new Error("Empty model response");

  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Model response did not contain JSON");
  return JSON.parse(candidate.slice(start, end + 1));
}

function cleanStr(value, maxLen = 400) {
  const s = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  return s.length <= maxLen ? s : `${s.slice(0, maxLen - 3)}...`;
}

function normalizeLocation(location) {
  return location.toLowerCase().match(/[\p{L}\p{N}]+/gu)
    ?.filter((word) => !["a", "an", "the"].includes(word))
    .join(" ") || "";
}

/**
 * Deterministically enforces the `separate` / `together` transition rules so the Kin always
 * receives consistent instructions even if the utility model misses an edge case.
 */
export function enforcePlanRules(rawPlan, { requestedMode, duration, personaName, kinName }) {
  const userLabel = personaName || "the user";
  const kinLabel = kinName || "the Kin";

  const priorState = rawPlan?.prior_state === "together" ? "together" : "separate";
  let effectiveMode;
  if (requestedMode === "separate" || requestedMode === "together") {
    effectiveMode = requestedMode;
  } else {
    effectiveMode =
      rawPlan?.effective_mode === "together" || rawPlan?.effective_mode === "separate"
        ? rawPlan.effective_mode
        : priorState;
  }

  let transitionNeeded = "none";
  if (priorState === "together" && effectiveMode === "separate") transitionNeeded = "part_ways";
  else if (priorState === "separate" && effectiveMode === "together") transitionNeeded = "meet_up";

  let transitionBeat = transitionNeeded === "none" ? null : cleanStr(rawPlan?.transition_beat, 350);
  if (transitionNeeded === "part_ways" && !transitionBeat) {
    transitionBeat = `${kinLabel} and ${userLabel} wrap up the moment and naturally part ways before the ${duration.label} pass.`;
  } else if (transitionNeeded === "meet_up" && !transitionBeat) {
    transitionBeat = `${kinLabel} and ${userLabel} reconnect and meet up during the ${duration.label} span to spend the rest of the time together.`;
  }

  const beats = Array.isArray(rawPlan?.beats)
    ? rawPlan.beats.map((b) => cleanStr(b, 280)).filter(Boolean).slice(0, 4)
    : [];
  if (beats.length === 0) {
    beats.push(
      effectiveMode === "together"
        ? `${kinLabel} and ${userLabel} spend the ${duration.label} together and move somewhere new before the story resumes.`
        : `${kinLabel} spends the ${duration.label} apart from ${userLabel}, moving through the stretch of time while carrying over the mood of the last conversation.`
    );
  }

  const afterRaw = rawPlan?.after_state && typeof rawPlan.after_state === "object" ? rawPlan.after_state : {};
  const priorLocation = cleanStr(rawPlan?.prior_location, 180);
  const proposedLocation = cleanStr(afterRaw.location, 180);
  const locationWords = normalizeLocation(proposedLocation);
  const repeatsPriorLocation = locationWords === normalizeLocation(priorLocation);
  const refersToOldScene = /\b(?:same|current|previous|prior) (?:place|room|spot|location|setting|scene)\b/.test(locationWords);
  const location = repeatsPriorLocation || refersToOldScene ? "" : proposedLocation;
  const afterState = {
    together: effectiveMode === "together",
    location,
    mood: cleanStr(afterRaw.mood, 120) || "grounded and natural",
    present_moment: location ? cleanStr(afterRaw.present_moment, 280) : "",
  };

  return {
    prior_state: priorState,
    prior_location: priorLocation,
    prior_summary: cleanStr(rawPlan?.prior_summary, 280),
    effective_mode: effectiveMode,
    transition_needed: transitionNeeded,
    transition_beat: transitionBeat,
    beats,
    after_state: afterState,
    memory_fact: location ? cleanStr(rawPlan?.memory_fact, 700) : "",
  };
}

export function buildPlannerMessages({ kinName, personaName, groupName, now, duration, requestedMode, note, during, resume, priorTimeskip, transcript }) {
  const userLabel = personaName || "the user";
  const kinLabel = kinName || "the Kin";
  const clockStr = now.toLocaleString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const system = [
    "You are a narrative continuity engine for a conversational roleplay / companion chat.",
    "Given recent chat history and a requested timeskip, return ONLY a single valid JSON object (no prose outside JSON) planning what happened during the timeskip.",
    "Core rules:",
    "1. Accurately determine prior_state ('together' or 'separate') strictly from the conversation right before the timeskip: 'together' means physically in the same location; 'separate' means apart (texting, calling, or different places).",
    "2. Honor requested_mode strictly:",
    "   - 'separate': the Kin spends the duration WITHOUT the user. If prior_state was 'together', transition_needed MUST be 'part_ways' with a natural transition_beat explaining how they parted ways first.",
    "   - 'together': the Kin spends the duration WITH the user. If prior_state was 'separate', transition_needed MUST be 'meet_up' with a natural transition_beat explaining how and where they met up during the skip.",
    "   - 'auto': choose 'together' or 'separate' naturally from the immediate plans or current state in chat.",
    `3. Always refer to the user by their exact persona name ("${userLabel}") if provided—never invent another name.`,
    "4. Keep beats grounded, emotionally consistent with open threads/tone in chat, and strictly proportional to the duration scale. Provide 2 to 4 crisp chronological beats so the Kin can narrate them smoothly in ONE message of up to 12 sentences.",
    "5. Do not invent dramatic tragedies, breakups, or wild twists unless clearly prompted by the chat or user note.",
    "6. Use 'During the skip' for the elapsed beats only. Use 'Next scene begins' for after_state (location, mood, and present_moment) only. Do not turn next-scene instructions into elapsed events or advance past the stated opening moment. If a field is missing, infer it from continuity; respect the requested mode.",
    "7. Unless the user specifies the setting in Next scene begins, move the Kin to a distinctly different physical setting by the end of the skip. Identify where the Kin was immediately before the skip in prior_location. A new time of day, a new activity in the same spot, or another name for the same place is insufficient.",
    "   - Pick a concrete destination the Kin can plausibly reach in the time available. Use a different nearby room or area for a short skip or when travel is constrained. Use a destination from the user's note or established plans when it fits.",
    "   - Include how the Kin gets there in the elapsed beats, respecting whether the user comes along. Set present_moment to an action already underway at that destination, with a detail that places the reader there.",
    "JSON schema to output:",
    "{",
    '  "prior_state": "together" | "separate",',
    '  "prior_location": "the Kin\'s physical location just before the skip, or null if unknown",',
    '  "prior_summary": "1 concise sentence summarizing where they were and what was happening right before the skip",',
    '  "effective_mode": "together" | "separate",',
    '  "transition_needed": "part_ways" | "meet_up" | "none",',
    '  "transition_beat": "1-2 sentences explaining how they parted ways or met up, or null if transition_needed is none",',
    '  "beats": ["chronological beat 1", "chronological beat 2", "... (2-4 beats)"],',
    '  "after_state": {',
    '    "together": true | false,',
    '    "location": "concrete new physical setting, distinct from prior_location",',
    '    "mood": "short emotional atmosphere",',
    '    "present_moment": "1 sentence describing the exact present moment where the story resumes"',
    "  },",
    '  "memory_fact": "1 compact factual paragraph (under 500 chars) summarizing what happened during the timeskip and where they stand now, using exact names"',
    "}",
  ].join("\n");

  const userParts = [
    `Kin: ${kinLabel}`,
    `User persona name: ${personaName || "(not shown in recent messages — refer to as 'the user')"}`,
    ...(groupName ? [`Group chat: ${groupName}`] : []),
    `Current local clock: ${clockStr}`,
    `Requested duration: ${duration.label} (scale: ${duration.scale.tier})`,
    `Scale guidance: ${duration.scale.guidance}`,
    `Requested mode: ${requestedMode}`,
    ...(note ? [`User note / constraint: ${note}`] : []),
    ...(during ? [`During the skip: ${during}`] : []),
    ...(resume ? [`Next scene begins: ${resume}`] : []),
    ...(priorTimeskip
      ? [
          `Previous timeskip context: ${priorTimeskip.durationLabel} (${priorTimeskip.effectiveMode}) — ${priorTimeskip.memoryFact || priorTimeskip.afterState?.location || ""}`,
        ]
      : []),
    "",
    "Recent conversation immediately before the timeskip:",
    transcript || "(No recent messages in the last 14 days. Assume a neutral starting state consistent with any previous timeskip context, defaulting to 'separate' if unknown.)",
  ];

  return [
    { role: "system", content: system },
    { role: "user", content: userParts.join("\n") },
  ];
}

async function callFlash(messages) {
  if (process.env.KIN_MOCK) {
    if (process.env.KIN_MOCK_AI !== undefined) return process.env.KIN_MOCK_AI;
    return JSON.stringify({
      prior_state: "together",
      prior_location: "the front porch",
      prior_summary: "Mock prior scene together.",
      effective_mode: "separate",
      transition_needed: "part_ways",
      transition_beat: "They said goodbye and went their separate ways.",
      beats: [
        "Settled back into routine over the span of time.",
        "Kept thinking back to their last conversation.",
      ],
      after_state: {
        together: false,
        location: "home in the evening",
        mood: "warm and reflective",
        present_moment: "Checking the phone after getting home.",
      },
      memory_fact: "A mock timeskip passed and they settled into the present moment.",
    });
  }

  const api = process.env.KIN_API;
  const token = process.env.KIN_TOKEN;
  if (!api || !token) throw new Error("Missing KIN_API or KIN_TOKEN for kin/flash call");

  const url = `${api.replace(/\/+$/, "")}/ai/chat/completions`;
  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "kin/flash",
          messages,
          temperature: 0.7,
          max_tokens: 900,
        }),
      });
      if (res.status === 429 || res.status >= 500) {
        const body = await res.text().catch(() => "");
        lastError = new Error(`kin/flash returned ${res.status}: ${body.slice(0, 160)}`);
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        throw lastError;
      }
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`kin/flash error ${res.status}: ${body.slice(0, 200)}`);
      }
      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content === "string" && content.trim()) return content;
      if (attempt === 1) return "";
      await new Promise((resolve) => setTimeout(resolve, 1200));
    } catch (error) {
      lastError = error;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
    }
  }
  throw lastError || new Error("kin/flash request failed");
}

export async function planTimeskip(context) {
  const messages = buildPlannerMessages(context);
  const rawText = await callFlash(messages);
  if (!rawText.trim()) {
    return {
      fallback: true,
      prior_state: null,
      effective_mode: context.requestedMode,
      transition_needed: "none",
      beats: [],
      after_state: {
        together: context.requestedMode === "auto" ? null : context.requestedMode === "together",
        location: "",
      },
    };
  }
  const parsed = extractJsonObject(rawText);
  return enforcePlanRules(parsed, context);
}
