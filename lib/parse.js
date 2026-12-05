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

export function normalizeMode(value) {
  if (!value) return null;
  const clean = String(value).trim().toLowerCase();
  if (clean === "auto" || clean === "default" || clean === "none") return "auto";
  if (/^(separate|separately|apart|alone|solo)$/.test(clean)) return "separate";
  if (/^(together|jointly|with)$/.test(clean)) return "together";
  return null;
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
  if (approxMinutes < 60 * 36) {
    return {
      tier: "hours",
      guidance: "Hours or overnight span: reflect natural time-of-day shifts (afternoon to evening, overnight sleep, a shift, an outing, a flight or commute) and how the mood from the prior scene settles or evolves.",
    };
  }
  if (approxMinutes < 60 * 24 * 14) {
    return {
      tier: "days",
      guidance: "Multi-day span: weave a cohesive mini-arc with daily rhythm, 1-2 memorable small incidents, lingering thoughts or callbacks to open threads from the last conversation, and a natural landing moment.",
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
 * Parses a duration expression like "7-days", "4 hours", "10m", "half an hour", "overnight".
 * Returns { label, amount, unit, approxMinutes, scale, remainder } or null.
 */
export function parseDurationText(rawText) {
  let text = String(rawText ?? "").trim();
  if (!text) return null;
  text = text.replace(/^\/?timeskip\b[:\s-]*/i, "").trim();
  if (!text) return null;

  // Special common idioms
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

  const halfHour = text.match(/^half\s+(?:an?\s+)?(hour|hr|day|week|month|year)\b(.*)$/i);
  if (halfHour) {
    const unitKey = UNIT_ALIASES.get(halfHour[1].toLowerCase());
    if (unitKey) {
      const approxMinutes = 0.5 * UNIT_INFO[unitKey].minutes;
      return {
        label: `half a${unitKey === "hour" ? "n" : ""} ${unitKey}`,
        amount: 0.5,
        unit: unitKey,
        approxMinutes,
        scale: scaleForMinutes(approxMinutes),
        remainder: halfHour[2].trim(),
      };
    }
  }

  // Numeric + unit: "7-days", "4 hours", "10m", "1.5-hours"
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

  // Word number + unit: "a day", "a few hours", "a couple of days", "two weeks"
  const worded = text.match(/^(a couple of|couple of|a few|several|twelve|seven|eight|three|four|five|nine|one|two|six|ten|few|an|a)\s+([a-z]+)\b(.*)$/i);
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
 * Parses a raw `/TIMESKIP ...` chat command line.
 * Example: "/TIMESKIP 7-days separate while I'm in Chicago"
 */
export function parseSlashCommand(line) {
  const text = String(line ?? "").trim();
  const m = text.match(/^\/timeskip\b[:\s-]*(.*)$/i);
  if (!m) return null;
  const body = m[1].trim();
  if (!body) return { raw: text, duration: null, mode: null, note: "" };

  const dur = parseDurationText(body);
  let rest = dur ? dur.remainder : body;
  let mode = null;

  for (const { mode: candidate, regex } of MODE_PATTERNS) {
    const match = rest.match(regex);
    if (match) {
      mode = candidate;
      rest = (rest.slice(0, match.index) + " " + rest.slice(match.index + match[0].length)).trim();
      break;
    }
  }

  const note = rest.replace(/^[\s\-–—:,()]+/, "").replace(/\)$/, "").trim();
  return { raw: text, duration: dur, mode, note };
}

/**
 * Combines action input fields with optional raw slash-command recovery from chat.
 */
export function resolveTimeskipArgs(input = {}, rawSlashLine = null) {
  const parsedCommand = rawSlashLine ? parseSlashCommand(rawSlashLine) : null;
  const rawDuration = String(input.duration ?? "").trim();

  let duration = parseDurationText(rawDuration);
  let extractedMode = null;
  let extractedNote = "";

  if (duration && duration.remainder) {
    let rest = duration.remainder;
    for (const { mode: candidate, regex } of MODE_PATTERNS) {
      const match = rest.match(regex);
      if (match) {
        extractedMode = candidate;
        rest = (rest.slice(0, match.index) + " " + rest.slice(match.index + match[0].length)).trim();
        break;
      }
    }
    extractedNote = rest.replace(/^[\s\-–—:,()]+/, "").replace(/\)$/, "").trim();
  }

  if (!duration && parsedCommand?.duration) {
    duration = parsedCommand.duration;
  }

  // Fallback for valid freeform durations like "until Friday" or "the whole weekend"
  if (!duration && rawDuration) {
    const cleaned = rawDuration.replace(/^\/?timeskip\b[:\s-]*/i, "").trim();
    if (cleaned.length >= 2 && cleaned.length <= 60) {
      let rest = cleaned;
      for (const { mode: candidate, regex } of MODE_PATTERNS) {
        const match = rest.match(regex);
        if (match) {
          extractedMode = candidate;
          rest = (rest.slice(0, match.index) + " " + rest.slice(match.index + match[0].length)).trim();
          break;
        }
      }
      if (rest) {
        duration = {
          label: rest,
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

  const inputMode = normalizeMode(input.mode);
  // If the user explicitly typed "separate" or "together" in `/TIMESKIP ...`, treat that as ground truth.
  const explicitMode =
    (parsedCommand?.mode && (inputMode === null || inputMode === "auto") ? parsedCommand.mode : null) ||
    (inputMode && inputMode !== "auto" ? inputMode : null) ||
    extractedMode ||
    parsedCommand?.mode ||
    "auto";

  const note = String(input.note ?? "").trim() || extractedNote || parsedCommand?.note || "";

  return {
    ok: true,
    duration,
    mode: explicitMode,
    note: note.slice(0, 400),
  };
}
