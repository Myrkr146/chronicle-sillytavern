/**
 * CHRONICLE — src/schema.js
 * -----------------------------------------------------------
 * What a tracker IS. Types, fresh values, and the default set.
 * Adding a new tracker type = add one entry to TYPES here and
 * one renderer in src/ui/cards.js. Nothing else.
 *
 * A tracker:
 * { id, name, type, sendToAI, aiCanUpdate, config: {...}, value }
 */

export const TYPES = {
  text:     { label: "Text (one line)",     fresh: () => "" },
  number:   { label: "Number",              fresh: () => 0 },            // config.unit
  percent:  { label: "Percent (bar)",       fresh: () => 0 },
  progress: { label: "Progress X / Y",      fresh: (cfg) => ({ current: 0, max: cfg?.max ?? 100 }) },
  list:     { label: "List",                fresh: () => [] },           // config.keepLast (0 = unlimited)
  note:     { label: "Note (free text)",    fresh: () => "" },
  stats:    { label: "Stats grid",          fresh: () => [] },           // [{name, value, max?}]
  table:    { label: "Character table",     fresh: () => ({ rows: [] }) }, // config.columns[], rows: [{name, present, fields{}}]
};

/**
 * Table columns can be a plain string (text) or {name, kind}.
 * kind: "text" (default) or "int" (signed number, e.g. Relationship +15/-8).
 */
export function normCol(c) {
  return typeof c === "string" ? { name: c, kind: "text" } : { kind: "text", ...c };
}

let counter = 0;
export function newId() {
  return `tr_${Date.now().toString(36)}_${(counter++).toString(36)}`;
}

/** Create a tracker of a given type with sane config. */
export function createTracker(name, type, config = {}) {
  const meta = TYPES[type];
  if (!meta) throw new Error(`Unknown tracker type: ${type}`);
  return {
    id: newId(),
    name: name || "Unnamed",
    type,
    sendToAI: true,
    aiCanUpdate: true,
    autoUpdate: true,   // included in the \ud83d\udd01 auto pass (per-entry switch)
    config: {
      unit: config.unit ?? "",
      genHint: config.genHint ?? "",
      max: config.max ?? 100,
      keepLast: config.keepLast ?? 0,
      columns: config.columns ?? [],
    },
    value: meta.fresh(config),
  };
}

/**
 * The starter set — exactly the user's approved layout.
 * These are ordinary trackers: rename, edit, or delete freely.
 */
export function defaultTrackers() {
  const t = [];
  t.push(createTracker("Location", "text"));
  t.push(createTracker("Date", "text"));
  t.push(createTracker("Time", "text", {
    genHint: "Answer in 12-hour clock format (e.g. 04:20 PM).",
  }));
  t.push(createTracker("Weather", "text"));
  t.push(createTracker("Temperature", "text"));
  t.push(createTracker("Recent Events", "list", { keepLast: 5 }));
  t.push(createTracker("Inventory", "list"));
  t.push(createTracker("Present Characters", "table", {
    columns: ["Appearance", "Demeanor", { name: "Relationship", kind: "int" }, "Thoughts"],
  }));
  return t;
}
