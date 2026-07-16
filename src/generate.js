/**
 * CHRONICLE — src/generate.js
 * -----------------------------------------------------------
 * The heart of the design: the model only ever answers with a
 * VALUE ("guarded", "45", "sword, rope, torch") — never with
 * structure. One tiny request per field. Nothing to parse,
 * nothing to repair, nothing to break.
 */

import { ctx, settingsRoot } from "./ctx.js";
import { normCol } from "./schema.js";
import * as cx from "./codex.js";

/** The player's name (persona), so presence discovery can exclude them. */
function playerName() {
  return ctx().name1 || "the player";
}
import * as store from "./store.js";

/* ---------- context snippet ---------- */

/** Last N chat messages as plain text (HTML stripped). */
export function recentSceneText() {
  const n = settingsRoot().gen?.contextMessages ?? 6;
  const chat = ctx().chat ?? [];
  return chat
    .filter((m) => m?.mes && !m.is_system)
    .slice(-n)
    .map((m) => `${m.name}: ${String(m.mes).replace(/<[^>]*>/g, "").trim()}`)
    .join("\n\n");
}

/* ---------- the one true LLM call ---------- */

export const DEFAULT_GEN_PROMPT =
  "You maintain a roleplay state tracker. Answer with ONLY the requested value — " +
  "no explanations, no labels, no quotes, no punctuation around it, nothing else. " +
  "If something is not directly stated, infer the most plausible value from the scene. " +
  "Never answer with unknown, none, or an empty reply.";

function genConfig() {
  const root = settingsRoot();
  root.gen ??= {};
  return {
    systemPrompt: root.gen.systemPrompt || DEFAULT_GEN_PROMPT,
    useInstruct: root.gen.useInstruct ?? false,
  };
}

/** Resolve a tracker's "belongs to" subject into a display label. */
function subjectLabel(t) {
  let s = (t.config?.subject || "").trim();
  if (!s) return t.name;
  s = s.replace(/\{\{user\}\}/gi, ctx().name1 || "the player")
       .replace(/\{\{char\}\}/gi, ctx().name2 || "the character");
  return `${s}'s ${t.name}`;
}

/** One line telling the model whose story this is — prevents
 *  lore-prior guesses (inventing famous characters the card never mentions). */
function castLine() {
  const name2 = ctx().name2;
  return name2 ? `This roleplay's main character: ${name2}.\n` : "";
}

/**
 * Ask the model one tiny question; returns the cleaned reply.
 * IMPORTANT: instructOverride=true bypasses ST's instruct template.
 * Without it, ST wraps the question in the roleplay format with
 * character names, and the model just keeps roleplaying instead
 * of answering. Plain "Question/Answer:" completion works with
 * every instruct-tuned model and never triggers the character.
 */
export async function askValue(question, hint, maxLen = 60) {
  const scene = recentSceneText();

  const cfg = genConfig();
  const ask = async (extraNudge) => {
    const body =
      `${castLine()}Recent scene:\n${scene}\n\n` +
      `Question: ${question}\n${hint}${extraNudge}\nAnswer:`;
    // Plain mode: instructions inline, no template. Instruct mode:
    // ST's active instruct template wraps the call (for models that
    // only behave inside their chat template).
    const prompt = cfg.useInstruct ? body : `${cfg.systemPrompt}\n\n${body}`;
    const c = ctx();
    console.debug("[Chronicle] ask:\n" + prompt.slice(-600));
    let raw;
    try {
      raw = await c.generateRaw({
        prompt,
        systemPrompt: cfg.useInstruct ? cfg.systemPrompt : "",
        instructOverride: !cfg.useInstruct,
        quietToLoud: false,
        responseLength: maxLen,   // hard cap — a value, not a novel
      });
    } catch (err) {
      // Older positional signature: (prompt, api, instructOverride, quietToLoud, systemPrompt, responseLength)
      raw = await c.generateRaw(prompt, null, !cfg.useInstruct, false,
        cfg.useInstruct ? cfg.systemPrompt : "", maxLen);
    }
    const cleaned = clean(String(raw ?? ""));
    console.debug(`[Chronicle] raw: ${JSON.stringify(String(raw ?? "").slice(0, 200))} -> cleaned: ${JSON.stringify(cleaned)}`);
    return cleaned;
  };

  let v = await ask("");
  // Some models EOS instantly on an open question — one nudged retry.
  if (!v) v = await ask(" You must give your best answer based on the scene; never reply with unknown or nothing.");
  return v;
}

/**
 * Phrase the "current value" part of a question. When the value
 * is empty or junk we DON'T show a placeholder — models echo
 * "(unknown)" back instead of thinking. We just ask directly.
 */
function currentLine(label, value) {
  const sv = String(value ?? "").trim();
  const isJunk = sv === "" || /^[\W_]+$/.test(sv) || /^\(?(unknown|empty|none|n\/a)\)?$/i.test(sv);
  return isJunk
    ? `Based on the recent scene, what is "${label}"?`
    : `Current "${label}": ${sv}\nWhat is "${label}" now?`;
}

/**
 * Clean a raw model reply into a value.
 * Strategy: strip reasoning blocks, split into lines, strip a
 * leading "Label:" from each line, then return the first line(s)
 * that aren't placeholders, echoes, or junk. Multi-line survives
 * for notes; short fields take the first line via firstLine().
 */
const PLACEHOLDER = /^\(?(unknown|empty|none|n\/a|no change|same|not (mentioned|specified|stated|known))\)?\.?$/i;

function stripLabel(line) {
  // "Mira's Appearance: red hair" → "red hair" — but never eat times like "04:20".
  return line.replace(/^(?=[^:\n]{0,28}[A-Za-z])[\w'"’ .-]{1,28}:\s*/, "").trim();
}

function clean(text) {
  let v = text.trim();
  // Reasoning models (thinking blocks) — amputate before anything else.
  v = v.replace(/<think>[\s\S]*?<\/think>/gi, "");
  v = v.replace(/<thinking>[\s\S]*?<\/thinking>/gi, "");
  v = v.replace(/<\|channel\|>[\s\S]*?<\|message\|>/gi, "");
  v = v.replace(/<\|[^|>]{1,30}\|>/g, "");
  v = v.replace(/<\/?[a-z][\w-]{0,24}>/gi, "");        // leaked tags like <answer>
  v = v.split(/\nQuestion:|\nRecent scene:/)[0];      // cut prompt echoes
  v = v.replace(/^```[\s\S]*?\n|```$/g, "");          // stray code fences

  const good = [];
  const timeOnly = [];  // bare timestamps: junk for most fields, THE answer for a Time field
  for (let line of v.split("\n")) {
    line = line.trim();
    if (!line) { if (good.length) break; else continue; } // stop at blank after answer
    if (/^answer[:\s]*$/i.test(line)) { if (good.length) break; else continue; }
    if (/^[_*~=#-]{3,}/.test(line)) continue;            // junk decoration
    let c = line.replace(/^answer\s*[:=]\s*/i, "");
    c = stripLabel(c);
    c = c.replace(/^[:\-–—\s]+/, "");
    c = c.replace(/^["'`*\[\(]+|["'`*\]\)]+$/g, "");  // quotes/asterisks/brackets
    c = c.trim();
    if (!c || /^[\W_]+$/.test(c) || PLACEHOLDER.test(c)) continue;
    if (/^\d{1,2}:\d{2}\s*(AM|PM)?$/i.test(c)) { timeOnly.push(c); continue; }
    good.push(c);
  }
  if (good.length) return good.join("\n").trim();
  return timeOnly[0] ?? "";
}

const firstNumber = (v, fallback) => {
  const m = String(v).match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : fallback;
};
const firstLine = (v) => v.split("\n")[0].trim();

/* ---------- per-type update logic ---------- */

/**
 * Update one tracker from the scene. Sequential micro-calls;
 * onProgress(label) fires before each call so the UI can show it.
 * Returns true if anything was updated.
 */
export async function updateTracker(t, onProgress = () => {}, autoOnly = false) {
  const name = subjectLabel(t);
  const H = (base) => t.config?.genHint ? `${base} ${t.config.genHint}` : base;

  switch (t.type) {
    case "text": {
      onProgress(name);
      const v = await askValue(
        currentLine(name, t.value),
        H("Reply with a few words only."));
      if (v) store.setValue(t.id, firstLine(v));
      return !!v;
    }
    case "note": {
      onProgress(name);
      const v = await askValue(
        currentLine(name, t.value),
        H("Reply with 1-3 short sentences only."), 160);
      if (v) store.setValue(t.id, v);
      return !!v;
    }
    case "number": {
      onProgress(name);
      const v = await askValue(
        `Current "${name}": ${t.value}${t.config.unit ? " " + t.config.unit : ""}\nWhat is "${name}" now?`,
        H("Reply with a single number only."), 16);
      store.setValue(t.id, firstNumber(v, t.value));
      return true;
    }
    case "percent": {
      onProgress(name);
      const v = await askValue(
        `Current "${name}": ${t.value}%\nWhat is "${name}" now?`,
        H("Reply with a single number between 0 and 100 only."), 16);
      store.setValue(t.id, Math.max(0, Math.min(100, firstNumber(v, t.value))));
      return true;
    }
    case "progress": {
      onProgress(name);
      const cur = t.value ?? { current: 0, max: 100 };
      const v = await askValue(
        `Current "${name}": ${cur.current} out of ${cur.max}\nWhat is the current amount of "${name}" now (not the maximum)?`,
        H("Reply with a single number only."), 16);
      store.setValue(t.id, { ...cur, current: firstNumber(v, cur.current) });
      return true;
    }
    case "list": {
      onProgress(name);
      const items = (t.value ?? []).join(", ") || "(empty)";
      const v = await askValue(
        `Current "${name}": ${items}\nWhat is the updated "${name}" after the recent scene?`,
        H("Reply with a comma-separated list only. Keep unchanged items, remove lost ones, add new ones."), 100);
      if (v) {
        store.setValue(t.id, firstLine(v).split(",").map((s) => s.trim()).filter(Boolean));
      }
      return !!v;
    }
    case "stats": {
      const stats = structuredClone(t.value ?? []);
      for (const s of stats) {
        onProgress(`${name} · ${s.name}`);
        const label = s.max !== undefined && s.max !== "" ? `${s.value}/${s.max}` : s.value;
        const v = await askValue(
          `Current "${s.name}" (${name}): ${label}\nWhat is "${s.name}" now?`,
          H("Reply with a single number only."), 16);
        s.value = firstNumber(v, s.value);
      }
      store.setValue(t.id, stats);
      return true;
    }
    case "table": {
      const value = structuredClone(t.value ?? { rows: [] });
      const columns = (t.config.columns ?? []).map(normCol);

      // Step 1 — presence discovery: who is actually in the scene?
      onProgress(`${name} · who is present?`);
      const known = value.rows.map((r) => r.name).join(", ") || "(none yet)";
      const namesRaw = await askValue(
        `Known characters so far: ${known}\nWhich characters are physically present in the current scene? Do not include ${playerName()}.`,
        H("Reply with comma-separated character names only."), 60);
      const names = firstLine(namesRaw).split(",")
        .map((n) => n.trim().replace(/^(and|&)\s+/i, ""))
        .filter((n) => n && n.length < 40 && n.toLowerCase() !== playerName().toLowerCase());

      if (names.length) {
        // Merge: never delete a row — mark missing ones absent, add new ones.
        for (const row of value.rows) {
          row.present = names.some((n) => n.toLowerCase() === row.name.toLowerCase());
        }
        for (const n of names) {
          if (!value.rows.some((r) => r.name.toLowerCase() === n.toLowerCase())) {
            value.rows.push({ name: n, present: true, fields: {} });
          }
          // Link to the Codex: everyone present has, by definition, been met.
          try { cx.ensurePerson(n, true); } catch (e) { console.error("[Chronicle] codex link:", e); }
        }
      }

      for (const row of value.rows) {
        if (row.present === false) continue;
        if (autoOnly && row.autoUpdate === false) continue; // per-character 🔁 off
        await fillRowFields(t, row, columns, onProgress, H);
      }
      store.setValue(t.id, value);
      return true;
    }
    default:
      return false;
  }
}

/** Fill one character row's fields (used by table update and per-row \u21bb). */
async function fillRowFields(t, row, columns, onProgress, H) {
  // Shared table columns + this character's private extra fields.
  const allCols = [...columns, ...((row.extraCols ?? []).map(normCol))];
  for (const col of allCols) {
    if (row.fields?.[col.name] === null) continue; // switched off for this character
    onProgress(`${row.name} \u00b7 ${col.name}`);
    if (col.kind === "int") {
      const cur = Number(row.fields?.[col.name]) || 0;
      const shown = cur > 0 ? `+${cur}` : String(cur);
      const v = await askValue(
        `Character: ${row.name}\nCurrent "${row.name}'s ${col.name}": ${shown}\nWhat is it now?`,
        H("Reply with a single signed integer only (e.g. +15, -8, 0). " +
        "Change it by -10 to +10 only if a meaningful interaction happened in the recent scene; " +
        "otherwise repeat the current value exactly."), 12);
      const m2 = String(v).match(/[+-]?\d+/);
      if (m2) { row.fields ??= {}; row.fields[col.name] = parseInt(m2[0], 10); }
    } else {
      const v = await askValue(
        `Character: ${row.name}\n` + currentLine(`${row.name}'s ${col.name}`, row.fields?.[col.name]),
        col.name.toLowerCase() === "thoughts"
          ? H(`Reply with ONE short sentence (max 15 words) of ${row.name}'s current internal thought. Nothing longer.`)
          : H("Reply with a few words only."),
        col.name.toLowerCase() === "thoughts" ? 48 : 40);
      if (v) { row.fields ??= {}; row.fields[col.name] = firstLine(v); }
    }
  }
}

/** Update ONE character row of a table tracker (the per-row \u21bb). */
export async function updateTableRow(t, rowName, onProgress = () => {}) {
  const H = (base) => t.config?.genHint ? `${base} ${t.config.genHint}` : base;
  const value = structuredClone(t.value ?? { rows: [] });
  const columns = (t.config.columns ?? []).map(normCol);
  const row = value.rows.find((r) => r.name === rowName);
  if (!row) return;
  await fillRowFields(t, row, columns, onProgress, H);
  store.setValue(t.id, value);
}

/* =====================================================
   CODEX GENERATION — discovery & per-entry updates.
   Same law as trackers: the model speaks names and short
   descriptions only; the app owns all structure.
   ===================================================== */

/** Split a comma list answer into clean names. */
function nameList(raw, excludeUser = true) {
  const user = playerName().toLowerCase();
  return firstLine(raw).split(",")
    .map((n) => n.trim().replace(/^(and|&)\s+/i, ""))
    .filter((n) => n && n.length < 40)
    .filter((n) => !excludeUser || n.toLowerCase() !== user);
}

/** World discovery: find places mentioned in the scene, add as "known". */
export async function discoverLocations(onProgress = () => {}) {
  onProgress("World \u00b7 looking for places");
  const known = cx.locations().map((l) => l.name).join(", ") || "(none yet)";
  const raw = await askValue(
    `Known places so far: ${known}\nWhich specific places are mentioned or visible in the recent scene that are NOT in that list? Named places or clear landmarks only (a village, a log house, a road\u2026).`,
    "Reply with a short comma-separated list of place names only, or the word none.", 60);
  let added = 0;
  for (const n of nameList(raw, false)) {
    if (n.toLowerCase() === "none") continue;
    if (cx.ensureLocation(n, "known")) added++;
  }
  return added;
}

/** People discovery: find people mentioned in the scene, add unmet. */
export async function discoverPeople(onProgress = () => {}) {
  onProgress("People \u00b7 looking for people");
  const known = cx.people().map((p) => p.name).join(", ") || "(none yet)";
  const raw = await askValue(
    `Known people so far: ${known}\nWhich characters are mentioned or appear in the recent scene that are NOT in that list? Do not include ${playerName()}.`,
    "Reply with a short comma-separated list of character names only, or the word none.", 60);
  let added = 0;
  for (const n of nameList(raw)) {
    if (n.toLowerCase() === "none") continue;
    if (cx.ensurePerson(n, false)) added++;
  }
  return added;
}

/** Update one location's description from the scene. */
export async function updateLocationDesc(loc, onProgress = () => {}) {
  onProgress(`${loc.name} \u00b7 description`);
  const v = await askValue(
    `Place: ${cx.locationPath(loc.id)}\nCurrent description: ${loc.desc || "(none)"}\nDescribe this place based on everything the scene shows.`,
    "Reply with 1-2 short sentences only.", 90);
  if (v) cx.updateLocation(loc.id, { desc: v });
  return !!v;
}

/** Update one person's description from the scene. */
export async function updatePersonDesc(p, onProgress = () => {}) {
  onProgress(`${p.name} \u00b7 description`);
  const v = await askValue(
    `Character: ${p.name}\nCurrent description: ${p.desc || "(none)"}\nDescribe them (appearance, role, manner) based on the scene.`,
    "Reply with 1-2 short sentences only.", 90);
  if (v) cx.updatePerson(p.id, { desc: v });
  return !!v;
}

/** Update one custom-section entry's note from the scene. */
export async function updateEntryDesc(entry, onProgress = () => {}) {
  onProgress(`${entry.name} \u00b7 update`);
  const v = await askValue(
    `Item: ${cx.entryPath(entry.id)}\nCurrent note: ${entry.desc || "(none)"}\nWrite the updated note for it based on the recent scene.`,
    "Reply with 1-2 short sentences only.", 90);
  if (v) cx.updateEntry(entry.id, { desc: v });
  return !!v;
}

/** Update every 👁 entry of one custom section. */
export async function updateSectionEntries(sectionId, onProgress = () => {}) {
  for (const e of cx.entryTree(sectionId)) {
    if (e.sendToAI === false) continue;
    await updateEntryDesc(e, onProgress);
  }
}

/** The auto pass for the Codex (each part opt-in, off by default). */
export async function updateCodexAuto(onProgress = () => {}) {
  const c = cx.codex();
  if (!c) return;
  try {
    if (c.worldAuto) await discoverLocations(onProgress);
    if (c.peopleAuto) await discoverPeople(onProgress);
    for (const s of cx.sections()) {
      if (s.autoUpdate) await updateSectionEntries(s.id, onProgress);
    }
  } catch (err) {
    console.error("[Chronicle] codex auto:", err);
  }
}

/**
 * Update every tracker marked "AI can update", one micro-call
 * at a time. onProgress(label) narrates; returns when done.
 */
export async function updateAll(onProgress = () => {}, autoOnly = false) {
  for (const t of store.trackers()) {
    if (!t.aiCanUpdate) continue;
    if (autoOnly && t.autoUpdate === false) continue; // skipped by its per-entry auto switch
    await updateTracker(t, onProgress, autoOnly);
  }
  // Codex joins the auto pass only through its own opt-in flags.
  if (autoOnly) await updateCodexAuto(onProgress);
}
