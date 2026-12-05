const USER_ROLES = new Set(["person", "user", "human", "me"]);
const KIN_ROLES = new Set(["kin", "ai", "assistant", "bot", "character"]);
const SLASH_EXTRACT_REGEX = /(?:^|[\s\n])(\/timeskip\b[^\n]*)/i;

function groupIdOf(msg) {
  if (!msg?.group) return null;
  if (typeof msg.group === "string") return msg.group;
  return msg.group.id ?? null;
}

export function extractSlashCommand(text) {
  const s = String(text ?? "");
  const m = s.match(SLASH_EXTRACT_REGEX);
  return m ? m[1].trim() : null;
}

export function isUserMessage(msg, { kinId = null, kinName = null, groupId = null } = {}) {
  const by = String(msg?.by ?? msg?.role ?? "").trim().toLowerCase();
  if (USER_ROLES.has(by)) return true;
  if (KIN_ROLES.has(by)) return false;
  if (kinId && by && by === String(kinId).toLowerCase()) return false;
  if (!by && !groupId && msg?.name && kinName) {
    return msg.name.trim().toLowerCase() !== kinName.trim().toLowerCase();
  }
  return false;
}

function cleanName(name) {
  const s = String(name ?? "").trim();
  return s.length > 0 && s.length <= 80 ? s : null;
}

function toMs(at) {
  if (typeof at === "number" && Number.isFinite(at)) {
    return at < 1e12 ? at * 1000 : at;
  }
  return Date.parse(at);
}

function formatAge(at, nowMs) {
  const ts = toMs(at);
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.max(0, Math.round((nowMs - ts) / 60000));
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h ago`;
  return `${Math.round(diffHr / 24)}d ago`;
}

/**
 * Filters chat history to the relevant 1:1 or group conversation, scrapes the user's active
 * persona name from the latest user message, detects any triggering `/timeskip` command line
 * (case-insensitive), and returns the prior messages + compact transcript for planning.
 */
export function analyzeHistory(rawMessages, { kinId = null, kinName = null, groupId = null, cachedPersona = null, allowSlashRecovery = true, now = new Date() } = {}) {
  const list = Array.isArray(rawMessages) ? rawMessages : [];
  const scoped = list.filter((msg) => {
    const g = groupIdOf(msg);
    if (groupId) return g === groupId;
    return !g;
  });

  // 1. Scrape active persona name from the most recent user message (even if it is `/timeskip ...`).
  let personaName = null;
  for (let i = scoped.length - 1; i >= 0; i--) {
    const msg = scoped[i];
    if (isUserMessage(msg, { kinId, kinName, groupId })) {
      const found = cleanName(msg.name);
      if (found) {
        personaName = found;
        break;
      }
    }
  }
  if (!personaName && cachedPersona) personaName = cleanName(cachedPersona);

  // 2. Detect and strip the triggering `/timeskip` command (and any brief Kin stub after it)
  // so the planner evaluates the conversation *prior* to firing the command.
  let prior = scoped;
  let slashCommandLine = null;
  if (scoped.length > 0) {
    const lastIdx = scoped.length - 1;
    const prevIdx = scoped.length - 2;
    const last = scoped[lastIdx];
    const prev = prevIdx >= 0 ? scoped[prevIdx] : null;
    const lastIsUser = isUserMessage(last, { kinId, kinName, groupId });
    const prevIsUser = prev ? isUserMessage(prev, { kinId, kinName, groupId }) : false;

    const lastSlash = lastIsUser ? extractSlashCommand(last.text) : null;
    const prevSlash = !lastIsUser && prev && prevIsUser ? extractSlashCommand(prev.text) : null;

    if (lastSlash) {
      if (allowSlashRecovery) slashCommandLine = lastSlash;
      prior = scoped.slice(0, lastIdx);
    } else if (prevSlash) {
      if (allowSlashRecovery) slashCommandLine = prevSlash;
      prior = scoped.slice(0, prevIdx);
    }
  }

  // 3. Build compact transcript from up to the last 30 prior messages (capped at ~10,000 chars).
  const nowMs = now.getTime();
  const tail = prior.slice(-30);
  const lines = [];
  let charBudget = 10000;

  for (let i = tail.length - 1; i >= 0; i--) {
    const msg = tail[i];
    const text = String(msg?.text ?? "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const userMsg = isUserMessage(msg, { kinId, kinName, groupId });
    const speaker = cleanName(msg.name) || (userMsg ? personaName || "User" : kinName || "Kin");
    const roleTag = userMsg ? "USER" : "KIN";
    const age = formatAge(msg.at, nowMs);
    const callTag = msg.call ? ", voice call" : "";
    const prefix = `[${age ? `${age}, ` : ""}${roleTag}${callTag}] ${speaker}: `;
    const clipped = text.length > 800 ? `${text.slice(0, 797)}...` : text;
    const line = `${prefix}${clipped}`;
    if (line.length > charBudget && lines.length > 0) break;
    lines.unshift(line);
    charBudget -= line.length + 1;
  }

  return {
    personaName,
    slashCommandLine,
    priorMessageCount: prior.length,
    transcript: lines.join("\n"),
  };
}
