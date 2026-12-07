import { readFileSync } from "node:fs";
import * as kin from "./lib/kin.js";
import { resolveTimeskipArgs } from "./lib/parse.js";
import { analyzeHistory } from "./lib/history.js";
import { planTimeskip } from "./lib/planner.js";
import { emptyState, getScope, recordTimeskip, removeTimeskip, scopeKeyFor } from "./lib/store.js";
import { formatKinResult, formatMemoryFact } from "./lib/format.js";

const STATE_FILE = "timeskips.json";
const HISTORY_DAYS = 14;
const TELL_TTL_HOURS = 72;

function loadState() {
  const text = kin.filesGet(STATE_FILE);
  if (text === null) return emptyState();
  const parsed = JSON.parse(text);
  if (parsed?.v !== 1 || typeof parsed.scopes !== "object" || !parsed.scopes) {
    throw new Error(`${STATE_FILE} is not in the expected format`);
  }
  return { ...emptyState(), ...parsed };
}

function resolveContextIds(trigger, kins) {
  const input = trigger.input ?? {};
  const fromKin = Boolean(trigger.kin);
  const kinId = trigger.kin || input.kin_id || kins[0]?.id || null;
  const groupId = trigger.group || input.group_id || null;

  const kinObj = kins.find((k) => k.id === kinId) || kins[0] || null;
  const kinName = kinObj?.name || null;

  let groupName = null;
  if (groupId) {
    for (const k of kins) {
      const g = (k.groups ?? []).find((item) => item.id === groupId);
      if (g?.name) {
        groupName = g.name;
        break;
      }
    }
  }

  return { fromKin, kinId, kinName, groupId, groupName };
}

async function handleTimeskip(state, trigger, now) {
  const kins = kin.kinsJson();
  const { fromKin, kinId, kinName, groupId, groupName } = resolveContextIds(trigger, kins);
  const scopeKey = scopeKeyFor({ kinId, groupId });
  const prevScope = getScope(state, scopeKey);

  const rawChat = kin.chat({ days: HISTORY_DAYS, kin: kinId, groups: Boolean(groupId) });
  const history = analyzeHistory(rawChat, {
    kinId,
    kinName,
    groupId,
    cachedPersona: prevScope.lastPersonaName,
    allowSlashRecovery: fromKin,
    now,
  });

  const args = resolveTimeskipArgs(trigger.input ?? {}, history.slashCommandLine);
  if (!args.ok) {
    kin.end(args.error, { failed: true });
    return;
  }

  const priorTimeskip = prevScope.entries?.[0] ?? null;
  const plan = await planTimeskip({
    kinName,
    personaName: history.personaName,
    groupName,
    now,
    duration: args.duration,
    requestedMode: args.mode,
    note: args.note,
    during: args.during,
    resume: args.resume,
    priorTimeskip,
    transcript: history.transcript,
  });

  const memoryFact = formatMemoryFact(plan, {
    duration: args.duration,
    personaName: history.personaName,
    kinName,
  });

  const { state: nextState } = recordTimeskip(state, {
    scopeKey,
    kinId,
    kinName,
    groupId,
    groupName,
    personaName: history.personaName,
    entry: {
      at: now.toISOString(),
      durationLabel: args.duration.label,
      durationTier: args.duration.scale.tier,
      requestedMode: args.mode,
      effectiveMode: plan.effective_mode,
      priorState: plan.prior_state,
      priorSummary: plan.prior_summary,
      transitionNeeded: plan.transition_needed,
      transitionBeat: plan.transition_beat,
      beats: plan.beats,
      afterState: plan.after_state,
      note: args.note || null,
      during: args.during || null,
      resume: args.resume || null,
      personaName: history.personaName,
      kinName,
      memoryFact,
    },
  });

  kin.filesPut(STATE_FILE, JSON.stringify(nextState));

  kin.tell(memoryFact, {
    key: "timeskip_latest",
    ttl: TELL_TTL_HOURS,
    kin: kinId || undefined,
    group: groupId || undefined,
  });

  const result = formatKinResult(plan, {
    duration: args.duration,
    personaName: history.personaName,
    kinName,
    groupName,
    note: args.note,
    during: args.during,
    resume: args.resume,
  });

  kin.end(result);
}

function handleDelete(state, trigger) {
  const scopeKey = String(trigger.input?.scope_key ?? "").trim();
  const entryId = String(trigger.input?.entry_id ?? "").trim();
  if (!scopeKey || !entryId) {
    kin.end("Specify which timeskip entry to remove.", { failed: true });
    return;
  }

  const removed = removeTimeskip(state, scopeKey, entryId);
  if (!removed) {
    kin.end("That timeskip entry was not found.", { failed: true });
    return;
  }

  kin.filesPut(STATE_FILE, JSON.stringify(removed.state));

  if (removed.wasLatest) {
    const targetKin = removed.scope.kinId || undefined;
    const targetGroup = removed.scope.groupId || undefined;
    if (removed.newLatest?.memoryFact) {
      kin.tell(removed.newLatest.memoryFact, {
        key: "timeskip_latest",
        ttl: TELL_TTL_HOURS,
        kin: targetKin,
        group: targetGroup,
      });
    } else {
      kin.tell("", {
        key: "timeskip_latest",
        ttl: 0,
        kin: targetKin,
        group: targetGroup,
      });
    }
  }

  kin.end(`Removed ${removed.removed.durationLabel} timeskip.`);
}

async function main() {
  const raw = readFileSync(0, "utf8").trim();
  const trigger = raw ? JSON.parse(raw) : {};
  const now = new Date();
  const state = loadState();

  if (trigger.trigger === "action" && trigger.action === "timeskip") {
    await handleTimeskip(state, trigger, now);
    return;
  }

  if (trigger.trigger === "action" && trigger.action === "delete_timeskip") {
    handleDelete(state, trigger);
    return;
  }

  kin.end("Nothing to do.");
}

main().catch((error) => {
  console.error(error);
  const message = `Timeskip hit a problem: ${String(error?.message ?? error).slice(0, 300)}`;
  try {
    kin.end(message, { failed: true });
  } catch {}
  process.exitCode = 1;
});
