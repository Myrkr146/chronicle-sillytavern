/**
 * CHRONICLE — src/store.js
 * -----------------------------------------------------------
 * Where tracker state LIVES and how it changes.
 * Per-chat trackers  → chat metadata (saved inside the chat file,
 *                      travels with the chat, survives everything)
 * Presets & options  → extension settings (global, all chats)
 *
 * No other file writes state directly; they all go through here.
 */

import { chatMeta, saveChatMeta, settingsRoot, saveSettings } from "./ctx.js";
import { emit } from "./bus.js";
import { defaultTrackers, createTracker } from "./schema.js";

const KEY = "chronicle";

/** Get this chat's Chronicle state, creating defaults on first use. */
export function state() {
  const meta = chatMeta();
  if (!meta) return null; // no chat open
  if (!meta[KEY]) {
    meta[KEY] = { version: 1, trackers: defaultTrackers() };
    saveChatMeta();
  }
  return meta[KEY];
}

export function trackers() {
  return state()?.trackers ?? [];
}

export function getTracker(id) {
  return trackers().find((t) => t.id === id) ?? null;
}

export function persist() {
  saveChatMeta();
  emit("changed");
}

/* ---------- tracker operations ---------- */

export function addTracker(name, type, config) {
  const s = state();
  if (!s) return null;
  const tracker = createTracker(name, type, config);
  s.trackers.push(tracker);
  persist();
  return tracker;
}

export function removeTracker(id) {
  const s = state();
  if (!s) return;
  s.trackers = s.trackers.filter((t) => t.id !== id);
  persist();
}

export function moveTracker(id, direction) {
  const s = state();
  if (!s) return;
  const i = s.trackers.findIndex((t) => t.id === id);
  const j = i + direction;
  if (i < 0 || j < 0 || j >= s.trackers.length) return;
  [s.trackers[i], s.trackers[j]] = [s.trackers[j], s.trackers[i]];
  persist();
}

/** Apply a partial update ({name, sendToAI, config…}) to a tracker. */
export function updateTracker(id, patch) {
  const t = getTracker(id);
  if (!t) return;
  if (patch.config) { Object.assign(t.config, patch.config); delete patch.config; }
  Object.assign(t, patch);
  persist();
}

/** Set a tracker's value (whole value — cards mutate copies, then set). */
export function setValue(id, value) {
  const t = getTracker(id);
  if (!t) return;
  t.value = value;

  // Lists with a keepLast limit trim from the front (oldest out).
  if (t.type === "list" && t.config.keepLast > 0 && Array.isArray(value)) {
    t.value = value.slice(-t.config.keepLast);
  }
  persist();
}

/* ---------- presets (global tracker sets) ---------- */

export function listPresets() {
  const root = settingsRoot();
  return Object.keys(root.presets ?? {}).sort();
}

export function savePreset(name) {
  const root = settingsRoot();
  root.presets ??= {};
  // Deep copies so later edits don't silently change the preset.
  // v1.0: presets carry the whole world — trackers AND the Codex.
  root.presets[name] = {
    trackers: structuredClone(trackers()),
    codex: structuredClone(state()?.codex ?? null),
  };
  saveSettings();
}

export function loadPreset(name) {
  const root = settingsRoot();
  const preset = root.presets?.[name];
  const s = state();
  if (!preset || !s) return false;
  if (Array.isArray(preset)) {
    // Old-format preset (trackers only) — still loads fine.
    s.trackers = structuredClone(preset);
  } else {
    s.trackers = structuredClone(preset.trackers ?? []);
    if (preset.codex) s.codex = structuredClone(preset.codex);
  }
  persist();
  return true;
}

export function deletePreset(name) {
  const root = settingsRoot();
  if (root.presets?.[name]) {
    delete root.presets[name];
    saveSettings();
  }
}
