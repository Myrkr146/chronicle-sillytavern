/**
 * CHRONICLE — src/codex.js
 * -----------------------------------------------------------
 * The Codex: the world's permanent registry. Unlike trackers
 * (volatile scene state), Codex entries never reset: locations
 * don't disappear, people remember whether they've met you.
 *
 * Lives in the same chat metadata block as trackers:
 *   state().codex = { locations: [...], people: [...] }
 *
 * location: { id, name, desc, parentId, status, current }
 *   status: "visited" | "known" | "unknown"
 *   current: true on at most ONE location ("we are here")
 * person:   { id, name, desc, met, metNote, sendToAI,
 *             schedule: [{ time, activity }] }
 */

import { state, persist } from "./store.js";
import { newId } from "./schema.js";

export function codex() {
  const s = state();
  if (!s) return null;
  s.codex ??= { locations: [], people: [] };
  s.codex.locations ??= [];
  s.codex.people ??= [];
  // v1.0: user-made sections ("{{user}} house") holding entry trees.
  s.codex.sections ??= [];   // {id, name, sendToAI, autoUpdate}
  s.codex.entries ??= [];    // {id, sectionId, parentId, name, desc, sendToAI}
  return s.codex;
}

/** Persist codex flag changes made directly on the object. */
export function persistCodex() { persist(); }

/** Flags for the built-in World/People sections (send + auto). */
export function meta() {
  const c = codex();
  if (!c) return { worldSend: true, peopleSend: true, worldAuto: false, peopleAuto: false };
  c.meta ??= {};
  c.meta.worldSend ??= true;
  c.meta.peopleSend ??= true;
  c.meta.worldAuto ??= false;   // 🔁 discover places after replies
  c.meta.peopleAuto ??= false;  // 🔁 discover people after replies
  return c.meta;
}

export function setMeta(patch) {
  Object.assign(meta(), patch);
  persist();
}

/* ---------- custom sections (user-made panels) ---------- */

export function sections() { return codex()?.sections ?? []; }

export function addSection(name) {
  const c = codex();
  if (!c) return null;
  const s = { id: newId(), name, sendToAI: true, autoUpdate: false };
  c.sections.push(s);
  persist();
  return s;
}

export function updateSection(id, patch) {
  const s = sections().find((x) => x.id === id);
  if (!s) return;
  Object.assign(s, patch);
  persist();
}

export function moveSection(id, dir) {
  const c = codex();
  const i = c.sections.findIndex((s) => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= c.sections.length) return;
  [c.sections[i], c.sections[j]] = [c.sections[j], c.sections[i]];
  persist();
}

export function removeSection(id) {
  const c = codex();
  if (!c) return;
  c.sections = c.sections.filter((s) => s.id !== id);
  c.entries = c.entries.filter((e) => e.sectionId !== id);
  persist();
}

/* ---------- entries (tree items inside a custom section) ---------- */

export function entries(sectionId) {
  return (codex()?.entries ?? []).filter((e) => e.sectionId === sectionId);
}

export function addEntry(sectionId, name, parentId = null) {
  const c = codex();
  if (!c) return null;
  const e = { id: newId(), sectionId, parentId, name, desc: "", sendToAI: true };
  c.entries.push(e);
  persist();
  return e;
}

export function updateEntry(id, patch) {
  const e = (codex()?.entries ?? []).find((x) => x.id === id);
  if (!e) return;
  Object.assign(e, patch);
  persist();
}

export function moveEntry(id, dir) {
  // Reorder among siblings (same section, same parent).
  const c = codex();
  const all = c.entries;
  const e = all.find((x) => x.id === id);
  if (!e) return;
  const siblings = all.filter((x) => x.sectionId === e.sectionId && (x.parentId ?? null) === (e.parentId ?? null));
  const si = siblings.findIndex((x) => x.id === id);
  const sj = si + dir;
  if (sj < 0 || sj >= siblings.length) return;
  const a = all.indexOf(siblings[si]);
  const b = all.indexOf(siblings[sj]);
  [all[a], all[b]] = [all[b], all[a]];
  persist();
}

export function removeEntry(id) {
  const c = codex();
  if (!c) return;
  const gone = c.entries.find((e) => e.id === id);
  for (const e of c.entries) {
    if (e.parentId === id) e.parentId = gone?.parentId ?? null; // children move up
  }
  c.entries = c.entries.filter((e) => e.id !== id);
  persist();
}

/** Entries of a section as a flat, depth-annotated tree. */
export function entryTree(sectionId) {
  const all = entries(sectionId);
  const out = [];
  const walk = (parentId, depth) => {
    for (const e of all.filter((x) => (x.parentId ?? null) === parentId)) {
      out.push({ ...e, depth });
      walk(e.id, depth + 1);
    }
  };
  walk(null, 0);
  for (const e of all) if (!out.some((o) => o.id === e.id)) out.push({ ...e, depth: 0 });
  return out;
}

/** "House > Kitchen > Pantry" path for an entry. */
export function entryPath(id) {
  const all = codex()?.entries ?? [];
  const parts = [];
  let node = all.find((e) => e.id === id);
  let guard = 0;
  while (node && guard++ < 20) {
    parts.unshift(node.name);
    node = all.find((e) => e.id === node.parentId);
  }
  return parts.join(" > ");
}

/* ---------- safe merges used by AI discovery ---------- */

/** Add a location by name if it doesn't exist (never deletes). */
export function ensureLocation(name, status = "known") {
  const c = codex();
  if (!c || !name) return null;
  const hit = c.locations.find((l) => l.name.toLowerCase() === name.toLowerCase());
  if (hit) return hit;
  const loc = { id: newId(), name, desc: "", parentId: null, status, current: false };
  c.locations.push(loc);
  persist();
  return loc;
}

/** Add a person by name if they don't exist (never deletes). */
export function ensurePerson(name, met = false) {
  const c = codex();
  if (!c || !name) return null;
  const hit = c.people.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (hit) {
    if (met && !hit.met) { hit.met = true; persist(); }
    return hit;
  }
  const p = { id: newId(), name, desc: "", met, metNote: "", sendToAI: true, schedule: [] };
  c.people.push(p);
  persist();
  return p;
}

/* ---------- locations ---------- */

export function locations() { return codex()?.locations ?? []; }

export function addLocation(name, parentId = null) {
  const c = codex();
  if (!c) return null;
  const loc = { id: newId(), name, desc: "", parentId, status: "known", current: false };
  c.locations.push(loc);
  persist();
  return loc;
}

export function updateLocation(id, patch) {
  const loc = locations().find((l) => l.id === id);
  if (!loc) return;
  Object.assign(loc, patch);
  persist();
}

/** Mark one location as "we are here" (or clear with null). */
export function setCurrentLocation(id) {
  for (const l of locations()) l.current = l.id === id;
  persist();
}

export function removeLocation(id) {
  const c = codex();
  if (!c) return;
  // Children move up to the deleted location's parent — never lost.
  const gone = c.locations.find((l) => l.id === id);
  for (const l of c.locations) {
    if (l.parentId === id) l.parentId = gone?.parentId ?? null;
  }
  c.locations = c.locations.filter((l) => l.id !== id);
  persist();
}

/** Locations as a flat, depth-annotated tree (for rendering). */
export function locationTree() {
  const all = locations();
  const out = [];
  const walk = (parentId, depth) => {
    for (const l of all.filter((x) => (x.parentId ?? null) === parentId)) {
      out.push({ ...l, depth });
      walk(l.id, depth + 1);
    }
  };
  walk(null, 0);
  // Orphans (parent deleted in odd ways) still show up.
  for (const l of all) if (!out.some((o) => o.id === l.id)) out.push({ ...l, depth: 0 });
  return out;
}

export function currentLocation() {
  return locations().find((l) => l.current) ?? null;
}

/** Full path of a location: "Valley > Village > Tavern". */
export function locationPath(id) {
  const all = locations();
  const parts = [];
  let node = all.find((l) => l.id === id);
  let guard = 0;
  while (node && guard++ < 20) {
    parts.unshift(node.name);
    node = all.find((l) => l.id === node.parentId);
  }
  return parts.join(" > ");
}

/* ---------- people ---------- */

export function people() { return codex()?.people ?? []; }

export function addPerson(name) {
  const c = codex();
  if (!c) return null;
  const p = { id: newId(), name, desc: "", met: false, metNote: "", sendToAI: true, schedule: [] };
  c.people.push(p);
  persist();
  return p;
}

export function updatePerson(id, patch) {
  const p = people().find((x) => x.id === id);
  if (!p) return;
  Object.assign(p, patch);
  persist();
}

export function removePerson(id) {
  const c = codex();
  if (!c) return;
  c.people = c.people.filter((p) => p.id !== id);
  persist();
}
