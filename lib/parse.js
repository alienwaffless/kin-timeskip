const UNIT_INFO = {
  second: { canonical: "second", plural: "seconds", minutes: 1 / 60 },
  minute: { canonical: "minute", plural: "minutes", minutes: 1 },
  hour: { canonical: "hour", plural: "hours", minutes: 60 },
  day: { canonical: "day", plural: "days", minutes: 60 * 24 },
  week: { canonical: "week", plural: "weeks", minutes: 60 * 24 * 7 },
  month: { canonical: "month", plural: "months", minutes: 60 * 24 * 30 },
  year: { canonical: "year", plural: "years", minutes: 60 * 24 * 365 },
};

const UNIT_ALIASES = new Map([
  ["s", "second"], ["sec", "second"], ["secs", "second"], ["second", "second"], ["seconds", "second"],
  ["m", "minute"], ["min", "minute"], ["mins", "minute"], ["minute", "minute"], ["minutes", "minute"],
  ["h", "hour"], ["hr", "hour"], ["hrs", "hour"], ["hour", "hour"], ["hours", "hour"],
  ["d", "day"], ["day", "day"], ["days", "day"],
  ["w", "week"], ["wk", "week"], ["wks", "week"], ["week", "week"], ["weeks", "week"],
  ["mo", "month"], ["mos", "month"], ["mon", "month"], ["month", "month"], ["months", "month"],
  ["y", "year"], ["yr", "year"], ["yrs", "year"], ["year", "year"], ["years", "year"],
]);

const WORD_NUMBERS = new Map([
  ["a", 1], ["an", 1], ["one", 1], ["two", 2], ["three", 3], ["four", 4], ["five", 5],
  ["six", 6], ["seven", 7], ["eight", 8], ["nine", 9], ["ten", 10], ["twelve", 12],
  ["couple", 2], ["few", 3], ["several", 4], ["half", 0.5],
]);

const MODE_PATTERNS = [
  { mode: "separate", regex: /\b(separate|separately|apart|alone|solo)\b/i },
  { mode: "together", regex: /\b(together|jointly)\b/i },
];

const LEADING_MODE_REGEX = /^(separate|separately|apart|alone|solo|together|jointly|auto)\b[\s,:–—-]*(.*)$/i;

export function normalizeMode(value) {
  if (!value) return null;
  const clean = String(value).trim().toLowerCase();
  if (clean === "auto" || clean === "default" || clean === "none") return "auto";
  if (/^(separate|separately|apart|alone|solo)$/.test(clean)) return "separate";
  if (/^(together|jointly|with)$/.test(clean)) return "together";
  return null;
}

function stripModeFromText(text) {
  const full = String(text ?? "").trim();
  // Company words inside a labelled narrative section are not mode flags.
  const boundary = full.search(/(?:^|\s)(?:during|resume)\s*:/i);
  const suffix = boundary < 0 ? "" : full.slice(boundary).trim();
  let rest = boundary < 0 ? full : full.slice(0, boundary).trim();
  let mode = null;
  for (const { mode: candidate, regex } of MODE_PATTERNS) {
    const match = rest.match(regex);
    if (match) {
      mode = candidate;
      rest = (rest.slice(0, match.index) + " " + rest.slice(match.index + match[0].length)).replace(/\s+/g, " ").trim();
      break;
    }
  }
  return { mode, rest: [rest, suffix].filter(Boolean).join(" ") };
}

function cleanNote(text) {
  return String(text ?? "")
    .trim()
    .replace(/^[\s\-–—:,()]+/, "")
    .replace(/\)$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitContext(text) {
  const sections = [...text.matchAll(/(?:^|\s)(during|resume)\s*:\s*/gi)];
  const result = { note: cleanNote(sections.length ? text.slice(0, sections[0].index) : text), during: "", resume: "" };
  sections.forEach((section, i) => {
    const key = section[1].toLowerCase();
    const part = text.slice(section.index + section[0].length, sections[i + 1]?.index);
    result[key] = [result[key], part.trim()].filter(Boolean).join(" ");
  });
  return result;
}

function contextFromSlashOrInput(input, parsedCommand, extractedNote, modeExtraNote) {
  const fromAction = splitContext(cleanNote(String(input.note ?? "").trim() || extractedNote || modeExtraNote || ""));
  const fromSlash = splitContext(parsedCommand?.note || "");
  const cleanField = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
  return {
    note: (fromAction.note || fromSlash.note).slice(0, 400),
    during: (cleanField(input.during) || fromSlash.during || fromAction.during).slice(0, 400),
    resume: (cleanField(input.resume) || fromSlash.resume || fromAction.resume).slice(0, 400),
  };
}

export function scaleForMinutes(approxMinutes) {
  if (!Number.isFinite(approxMinutes) || approxMinutes <= 0) {
    return {
      tier: "custom",
      guidance: "Match the scale of the requested duration naturally without inventing out-of-scale plot twists.",
    };
  }
  if (approxMinutes < 90) {
    return {
      tier: "minutes",
      guidance: "Short immediate span (minutes): keep it grounded in a micro-beat—finishing a task, a short drive or walk, a breather, grabbing coffee, or wrapping up a moment. No big life changes.",
    };
  }
  if (approxMinutes < 60 * 24) {
    return {
      tier: "hours",
      guidance: "Hours or overnight span: reflect natural time-of-day shifts (afternoon to evening, overnight sleep, a shift, an outing, a flight or commute) and how the mood from the prior scene settles or evolves.",
    };
  }
  if (approxMinutes < 60 * 24 * 14) {
    return {
      tier: "days",
      guidance: "Day or multi-day span: weave a cohesive arc with daily rhythm, 1-2 memorable small incidents, lingering thoughts or callbacks to open threads from the last conversation, and a natural landing moment.",
    };
  }
  if (approxMinutes < 60 * 24 * 46) {
    return {
      tier: "weeks",
      guidance: "Multi-week span: show routines settling in, visible progress on plans or emotions from before the skip, a couple of standout moments, and how things feel now.",
    };
  }
  if (approxMinutes < 60 * 24 * 365) {
    return {
      tier: "months",
      guidance: "Multi-month montage: capture meaningful progression, routine or seasonal shifts, and a handful of defining memories while keeping continuity with earlier plans and feelings.",
    };
  }
  return {
    tier: "years",
    guidance: "Year-plus chapter jump: summarize major milestones, subtle personal growth, and how the bond and ongoing threads evolved across the long stretch of time.",
  };
}

function formatQuantity(amount, unitKey) {
  const info = UNIT_INFO[unitKey];
  const rounded = Number.isInteger(amount) ? String(amount) : String(Number(amount.toFixed(2)));
  const unitLabel = amount === 1 ? info.canonical : info.plural;
  return `${rounded} ${unitLabel}`;
}

/**
 * Parses a case-insensitive duration expression like "7-days", "4 HOURS", "10m",
 * "half an hour", "overnight", "a-day", or "a few days".
 * Returns { label, amount, unit, approxMinutes, scale, remainder } or null.
 */
export function parseDurationText(rawText) {
  let text = String(rawText ?? "").trim();
  if (!text) return null;
  text = text.replace(/^\/?timeskip\b[:\s-]*/i, "").trim();
  if (!text) return null;

  const overnight = text.match(/^(overnight|the next morning|next morning)\b(.*)$/i);
  if (overnight) {
    const approxMinutes = 8 * 60;
    return {
      label: overnight[1].toLowerCase() === "overnight" ? "overnight" : "until the next morning",
      amount: 8,
      unit: "hour",
      approxMinutes,
      scale: scaleForMinutes(approxMinutes),
      remainder: overnight[2].trim(),
    };
  }

  const halfUnit = text.match(/^half[\s-]+(?:an?[\s-]+)?(hour|hr|day|week|month|year)\b(.*)$/i);
  if (halfUnit) {
    const unitKey = UNIT_ALIASES.get(halfUnit[1].toLowerCase());
    if (unitKey) {
      const approxMinutes = 0.5 * UNIT_INFO[unitKey].minutes;
      return {
        label: `half a${unitKey === "hour" ? "n" : ""} ${unitKey}`,
        amount: 0.5,
        unit: unitKey,
        approxMinutes,
        scale: scaleForMinutes(approxMinutes),
        remainder: halfUnit[2].trim(),
      };
    }
  }

  // Numeric + unit: "7-days", "4 HOURS", "10m", "1.5-hours"
  const numeric = text.match(/^(\d+(?:\.\d+)?)\s*[-–—]?\s*([a-z]+)\b(.*)$/i);
  if (numeric) {
    const amount = Number(numeric[1]);
    const unitKey = UNIT_ALIASES.get(numeric[2].toLowerCase());
    if (Number.isFinite(amount) && amount > 0 && unitKey) {
      const approxMinutes = amount * UNIT_INFO[unitKey].minutes;
      return {
        label: formatQuantity(amount, unitKey),
        amount,
        unit: unitKey,
        approxMinutes,
        scale: scaleForMinutes(approxMinutes),
        remainder: numeric[3].trim(),
      };
    }
  }

  // Word number + unit: "a day", "a-day", "a few hours", "a couple of days", "two weeks"
  const worded = text.match(/^(a couple of|couple of|a few|several|twelve|seven|eight|three|four|five|nine|one|two|six|ten|few|an|a)[\s-]+([a-z]+)\b(.*)$/i);
  if (worded) {
    const numWord = worded[1].toLowerCase().replace(/^a\s+/, "").replace(/\s+of$/, "");
    const amount = WORD_NUMBERS.get(numWord);
    const unitKey = UNIT_ALIASES.get(worded[2].toLowerCase());
    if (amount && unitKey) {
      const approxMinutes = amount * UNIT_INFO[unitKey].minutes;
      return {
        label: `${worded[1].toLowerCase()} ${amount === 1 ? UNIT_INFO[unitKey].canonical : UNIT_INFO[unitKey].plural}`,
        amount,
        unit: unitKey,
        approxMinutes,
        scale: scaleForMinutes(approxMinutes),
        remainder: worded[3].trim(),
      };
    }
  }

  return null;
}

/**
 * Parses a case-insensitive `/timeskip ...` chat command line in either order:
 * - `/timeskip 7-days separate while I'm in Chicago`
 * - `/TIMESKIP separate 7-days`
 * - `/TimeSkip 10-minutes`
 */
export function parseSlashCommand(line) {
  const text = String(line ?? "").trim();
  const m = text.match(/^\/timeskip\b[:\s-]*(.*)$/i);
  if (!m) return null;
  let body = m[1].trim();
  if (!body) return { raw: text, duration: null, mode: null, note: "" };

  let leadingMode = null;
  const leadMatch = body.match(LEADING_MODE_REGEX);
  if (leadMatch && parseDurationText(leadMatch[2])) {
    leadingMode = normalizeMode(leadMatch[1]);
    body = leadMatch[2].trim();
  }

  const dur = parseDurationText(body);
  const tail = dur ? dur.remainder : body;
  const { mode: tailMode, rest } = stripModeFromText(tail);
  const mode = leadingMode || tailMode || null;
  const note = cleanNote(rest);

  return { raw: text, duration: dur, mode, note };
}

/**
 * Combines action input fields (all case-insensitive) with optional raw slash-command recovery from chat.
 */
export function resolveTimeskipArgs(input = {}, rawSlashLine = null) {
  const parsedCommand = rawSlashLine ? parseSlashCommand(rawSlashLine) : null;
  let rawDuration = String(input.duration ?? "").trim();

  let leadingDurationMode = null;
  const durLead = rawDuration.replace(/^\/?timeskip\b[:\s-]*/i, "").trim().match(LEADING_MODE_REGEX);
  if (durLead && parseDurationText(durLead[2])) {
    leadingDurationMode = normalizeMode(durLead[1]);
    rawDuration = durLead[2].trim();
  }

  let duration = parseDurationText(rawDuration);
  let extractedMode = leadingDurationMode;
  let extractedNote = "";

  if (duration && duration.remainder) {
    const stripped = stripModeFromText(duration.remainder);
    if (!extractedMode && stripped.mode) extractedMode = stripped.mode;
    extractedNote = cleanNote(stripped.rest);
  }

  if (!duration && parsedCommand?.duration) {
    duration = parsedCommand.duration;
  }

  // Fallback for valid freeform durations like "until Friday" or "the whole weekend"
  if (!duration && rawDuration) {
    const cleaned = rawDuration.replace(/^\/?timeskip\b[:\s-]*/i, "").trim();
    if (cleaned.length >= 2 && cleaned.length <= 60) {
      const stripped = stripModeFromText(cleaned);
      if (!extractedMode && stripped.mode) extractedMode = stripped.mode;
      // Reject purely numeric-zero inputs like "0-days" or "0 hours"
      if (stripped.rest && !/^0+(?:\.0+)?\s*[-–—]?\s*[a-z]+$/i.test(stripped.rest)) {
        duration = {
          label: stripped.rest,
          amount: null,
          unit: null,
          approxMinutes: null,
          scale: scaleForMinutes(null),
          remainder: "",
        };
      }
    }
  }

  if (!duration) {
    return {
      ok: false,
      error: 'Could not read the duration. Use a span like "10-minutes", "4-hours", "7-days", or "2-weeks".',
    };
  }

  // Parse input.mode case-insensitively, even if extra words were bundled into it
  const rawMode = String(input.mode ?? "").trim();
  let inputMode = normalizeMode(rawMode);
  let modeExtraNote = "";
  if (rawMode && !inputMode) {
    const stripped = stripModeFromText(rawMode);
    inputMode = stripped.mode;
    modeExtraNote = cleanNote(stripped.rest);
  }

  const explicitMode =
    (parsedCommand?.mode && (inputMode === null || inputMode === "auto") ? parsedCommand.mode : null) ||
    (inputMode && inputMode !== "auto" ? inputMode : null) ||
    extractedMode ||
    parsedCommand?.mode ||
    "auto";

  return {
    ok: true,
    duration,
    mode: explicitMode,
    ...contextFromSlashOrInput(input, parsedCommand, extractedNote, modeExtraNote),
  };
}
