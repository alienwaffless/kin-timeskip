"use strict";

const $ = (id) => document.getElementById(id);
const send = (message) => parent.postMessage(message, "*");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

let appState = null;
let attachedKins = [];
let openedContext = null; // { kind: "kin" | "group", kinId, groupId, label }
let selectedScopeKey = null;
let selectedMode = "auto";
let busy = false;
let busyTimer = null;

function formatTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${MONTHS[d.getMonth()]} ${d.getDate()} · ${hh}:${mm}`;
}

function setStatus(text, isError = false) {
  $("status").textContent = text;
  $("status").className = isError ? "status error" : "status";
}

function setBusy(on) {
  busy = on;
  for (const btn of document.querySelectorAll("button")) btn.disabled = on;
  clearTimeout(busyTimer);
  if (on) {
    busyTimer = setTimeout(() => {
      setBusy(false);
      setStatus("No response yet. Try again in a moment.", true);
    }, 65000);
  }
}

function act(name, input) {
  if (busy) return;
  setBusy(true);
  setStatus("Planning timeskip…");
  send({ kin: "action", name, input });
}

function availableScopes() {
  const map = new Map();
  for (const k of attachedKins) {
    const key = `kin:${k.id}`;
    map.set(key, { key, label: k.name || k.id, kinId: k.id, groupId: null });
  }
  if (openedContext?.kind === "group") {
    const key = `group:${openedContext.groupId}`;
    map.set(key, {
      key,
      label: openedContext.label || "Group chat",
      kinId: openedContext.kinId,
      groupId: openedContext.groupId,
    });
  }
  const saved = appState?.scopes ?? {};
  for (const [key, sc] of Object.entries(saved)) {
    if (!map.has(key)) {
      const label = sc.groupName || sc.kinName || key;
      map.set(key, { key, label, kinId: sc.kinId || null, groupId: sc.groupId || null });
    }
  }
  return [...map.values()];
}

function resolveSelectedScope() {
  const scopes = availableScopes();
  if (openedContext) {
    const targetKey = openedContext.kind === "group" ? `group:${openedContext.groupId}` : `kin:${openedContext.kinId}`;
    selectedScopeKey = targetKey;
    return scopes.find((s) => s.key === targetKey) || { key: targetKey, label: openedContext.label, kinId: openedContext.kinId, groupId: openedContext.groupId };
  }
  if (selectedScopeKey && scopes.some((s) => s.key === selectedScopeKey)) {
    return scopes.find((s) => s.key === selectedScopeKey);
  }
  selectedScopeKey = scopes[0]?.key ?? null;
  return scopes[0] ?? null;
}

function renderPicker(current) {
  const scopes = availableScopes();
  const wrap = $("scope-picker-wrap");
  const picker = $("scope-picker");

  if (openedContext) {
    wrap.hidden = true;
    $("scope-pill").textContent = openedContext.label || "Active chat";
    return;
  }

  if (scopes.length > 1) {
    wrap.hidden = false;
    picker.replaceChildren();
    for (const sc of scopes) {
      const opt = document.createElement("option");
      opt.value = sc.key;
      opt.textContent = sc.label;
      if (sc.key === current?.key) opt.selected = true;
      picker.append(opt);
    }
  } else {
    wrap.hidden = true;
  }

  $("scope-pill").textContent = current ? current.label : "No Kin attached";
}

function makePill(text, cls) {
  const span = document.createElement("span");
  span.className = `pill ${cls}`;
  span.textContent = text;
  return span;
}

function render() {
  const current = resolveSelectedScope();
  renderPicker(current);

  const scopeData = current ? appState?.scopes?.[current.key] ?? null : null;
  const entries = scopeData?.entries ?? [];
  const latest = entries[0] ?? null;

  // Continuity card
  const card = $("continuity-card");
  if (latest) {
    card.hidden = false;
    const isTogether = Boolean(latest.afterState?.together ?? latest.effectiveMode === "together");
    const badge = $("continuity-badge");
    badge.textContent = latest.effectiveMode === "auto" ? "Auto" : isTogether ? "Together" : "Separate";
    badge.className = `pill ${latest.effectiveMode === "auto" ? "subtle" : isTogether ? "together" : "separate"}`;

    $("continuity-location").textContent = latest.afterState?.location || "Updated after latest timeskip";
    const metaParts = [];
    if (latest.personaName || scopeData.lastPersonaName) {
      metaParts.push(`Persona: ${latest.personaName || scopeData.lastPersonaName}`);
    }
    if (latest.afterState?.mood) metaParts.push(`Mood: ${latest.afterState.mood}`);
    metaParts.push(`Last skip: ${latest.durationLabel}`);
    $("continuity-meta").textContent = metaParts.join(" · ");
  } else {
    card.hidden = true;
  }

  // Timeline
  const list = $("history");
  list.replaceChildren();
  $("entry-count").textContent = entries.length ? `${entries.length} logged` : "";
  $("history-empty").hidden = entries.length > 0;

  for (const entry of entries) {
    const li = document.createElement("li");
    li.className = "entry";

    const top = document.createElement("div");
    top.className = "entry-top";

    const badges = document.createElement("div");
    badges.className = "entry-badges";
    const dur = document.createElement("span");
    dur.className = "entry-dur";
    dur.textContent = entry.durationLabel || "Timeskip";
    badges.append(dur);
    if (entry.effectiveMode === "auto") badges.append(makePill("Auto", "subtle"));
    else if (entry.effectiveMode === "together") badges.append(makePill("Together", "together"));
    else badges.append(makePill("Separate", "separate"));
    if (entry.personaName) badges.append(makePill(entry.personaName, "subtle"));

    const time = document.createElement("span");
    time.className = "entry-meta";
    time.textContent = formatTime(entry.at);
    top.append(badges, time);
    li.append(top);

    if (entry.transitionNeeded === "part_ways" || entry.transitionNeeded === "meet_up") {
      const box = document.createElement("div");
      box.className = "transition-box";
      const label = document.createElement("strong");
      label.textContent = entry.transitionNeeded === "part_ways" ? "Parted ways: " : "Met up: ";
      box.append(label, document.createTextNode(entry.transitionBeat || ""));
      li.append(box);
    }

    if (Array.isArray(entry.beats) && entry.beats.length) {
      const ul = document.createElement("ul");
      ul.className = "beats";
      for (const beat of entry.beats) {
        const item = document.createElement("li");
        item.textContent = beat;
        ul.append(item);
      }
      li.append(ul);
    }

    const foot = document.createElement("div");
    foot.className = "entry-foot";
    const nowText = document.createElement("span");
    nowText.className = "entry-meta";
    nowText.textContent = entry.afterState?.location ? `Now: ${entry.afterState.location}` : "";

    const del = document.createElement("button");
    del.type = "button";
    del.className = "danger-ghost";
    del.textContent = "Remove";
    del.disabled = busy;
    del.addEventListener("click", () => {
      if (!current) return;
      act("delete_timeskip", { scope_key: current.key, entry_id: entry.id });
    });

    foot.append(nowText, del);
    li.append(foot);
    list.append(li);
  }
}

function submitTimeskip() {
  const duration = $("duration").value.trim();
  if (!duration) return setStatus("Enter a duration like 7-days or 4-hours.", true);
  const current = resolveSelectedScope();
  const input = { duration, mode: selectedMode };
  for (const field of ["during", "resume"]) {
    const value = $(field).value.trim();
    if (value) input[field] = value;
  }
  if (current?.kinId) input.kin_id = current.kinId;
  if (current?.groupId) input.group_id = current.groupId;
  act("timeskip", input);
}

function load() {
  send({ kin: "files.read", path: "timeskips.json" });
}

window.addEventListener("message", (event) => {
  const m = event.data;
  if (!m || typeof m !== "object") return;

  if (m.kin === "kins" && m.ok) {
    attachedKins = Array.isArray(m.kins) ? m.kins : [];
    if (typeof m.current === "string") {
      const found = attachedKins.find((k) => k.id === m.current);
      openedContext = { kind: "kin", kinId: m.current, groupId: null, label: found?.name || "This Kin" };
    } else if (m.current && typeof m.current === "object" && m.current.group?.id) {
      openedContext = {
        kind: "group",
        kinId: attachedKins[0]?.id || null,
        groupId: m.current.group.id,
        label: m.current.group.name || "Group chat",
      };
    } else {
      openedContext = null;
    }
    render();
  } else if (m.kin === "files.read" && m.path === "timeskips.json") {
    try {
      appState = m.body ? JSON.parse(m.body) : { v: 1, scopes: {} };
    } catch {
      setStatus("Couldn't read saved timeskip chronicle.", true);
      appState = { v: 1, scopes: {} };
    }
    render();
  } else if (m.kin === "action") {
    setBusy(false);
    if (m.ok) {
      if (m.name === "timeskip") {
        $("during").value = "";
        $("resume").value = "";
        setStatus("Timeskip logged and synced to your Kin.");
      } else {
        setStatus(m.summary || "Done.");
      }
    } else {
      setStatus(m.summary || "That didn't work.", true);
    }
    load();
  }
});

$("presets").addEventListener("click", (event) => {
  const btn = event.target.closest("button[data-dur]");
  if (!btn || busy) return;
  $("duration").value = btn.dataset.dur;
  $("duration").focus();
});

$("mode-group").addEventListener("click", (event) => {
  const btn = event.target.closest("button[data-mode]");
  if (!btn || busy) return;
  selectedMode = btn.dataset.mode;
  for (const el of $("mode-group").querySelectorAll(".seg")) {
    el.classList.toggle("active", el === btn);
  }
});

$("scope-picker").addEventListener("change", (event) => {
  selectedScopeKey = event.target.value;
  render();
});

$("run-btn").addEventListener("click", submitTimeskip);
for (const id of ["duration", "during", "resume"]) {
  $(id).addEventListener("keydown", (event) => {
    if (event.key === "Enter") submitTimeskip();
  });
}

send({ kin: "kins" });
load();
