import { randomUUID } from "node:crypto";

const MAX_ENTRIES_PER_SCOPE = 40;

export function emptyState() {
  return { v: 1, scopes: {} };
}

export function scopeKeyFor({ kinId = null, groupId = null } = {}) {
  if (groupId) return `group:${groupId}`;
  if (kinId) return `kin:${kinId}`;
  return "kin:default";
}

export function getScope(state, key) {
  return state.scopes?.[key] ?? {
    kinId: null,
    kinName: null,
    groupId: null,
    groupName: null,
    lastPersonaName: null,
    entries: [],
  };
}

export function recordTimeskip(state, { scopeKey, kinId, kinName, groupId, groupName, personaName, entry }) {
  const prev = getScope(state, scopeKey);
  const fullEntry = {
    id: entry.id || randomUUID().slice(0, 12),
    at: entry.at || new Date().toISOString(),
    ...entry,
  };
  const entries = [fullEntry, ...(prev.entries ?? [])].slice(0, MAX_ENTRIES_PER_SCOPE);
  const nextScope = {
    kinId: kinId ?? prev.kinId ?? null,
    kinName: kinName ?? prev.kinName ?? null,
    groupId: groupId ?? prev.groupId ?? null,
    groupName: groupName ?? prev.groupName ?? null,
    lastPersonaName: personaName || prev.lastPersonaName || null,
    entries,
  };
  return {
    entry: fullEntry,
    state: {
      ...state,
      v: 1,
      scopes: {
        ...(state.scopes ?? {}),
        [scopeKey]: nextScope,
      },
    },
  };
}

export function removeTimeskip(state, scopeKey, entryId) {
  const prev = state.scopes?.[scopeKey];
  if (!prev || !Array.isArray(prev.entries)) return null;
  const idx = prev.entries.findIndex((e) => e.id === entryId);
  if (idx < 0) return null;
  const [removed] = prev.entries.slice(idx, idx + 1);
  const entries = prev.entries.filter((e) => e.id !== entryId);
  const nextScope = { ...prev, entries };
  return {
    removed,
    wasLatest: idx === 0,
    newLatest: entries[0] ?? null,
    scope: nextScope,
    state: {
      ...state,
      v: 1,
      scopes: {
        ...(state.scopes ?? {}),
        [scopeKey]: nextScope,
      },
    },
  };
}
