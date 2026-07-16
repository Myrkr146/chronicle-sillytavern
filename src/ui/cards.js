/**
 * CHRONICLE — src/ui/cards.js
 * -----------------------------------------------------------
 * Renders one card per tracker and handles inline editing.
 * Everything is click-to-edit: click a value, type, Enter/blur.
 * Adding a new type? Write one render function, register it in
 * RENDERERS at the bottom. That's the whole contract.
 */

import * as store from "../store.js";
import { normCol } from "../schema.js";
import { emit } from "../bus.js";
import { updateTableRow } from "../generate.js";

/* ---------- tiny DOM helpers ---------- */

export function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Click-to-edit. Shows `display`; on click swaps to an input,
 * commits on Enter/blur, cancels on Escape.
 */
function editable(display, current, onCommit, { multiline = false, placeholder = "—" } = {}) {
  display.classList.add("chr-editable");
  if (String(current ?? "").trim() === "") display.classList.add("chr-empty");
  display.textContent = String(current ?? "") || placeholder;
  display.title = "Click to edit";

  display.addEventListener("click", () => {
    if (display.querySelector("input, textarea")) return;
    const input = multiline ? el("textarea") : el("input");
    input.value = current ?? "";
    if (!multiline) input.type = "text";
    input.className = "chr-edit-input";
    display.replaceChildren(input);
    input.focus();
    input.select?.();

    const commit = () => onCommit(input.value);
    const cancel = () => onCommit(current ?? ""); // re-render with old value

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (!multiline || e.ctrlKey)) { e.preventDefault(); input.blur(); }
      if (e.key === "Escape") { input.value = current ?? ""; input.blur(); }
      e.stopPropagation();
    });
    input.addEventListener("blur", () => {
      input.value === (current ?? "") ? cancel() : commit();
    });
  });
  return display;
}

const num = (v, fallback = 0) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
};

/* ---------- type renderers (each returns the card body) ---------- */

function renderText(t, rerender) {
  const body = el("div", "chr-body");
  body.appendChild(editable(el("div", "chr-value"), t.value, (v) => {
    store.setValue(t.id, v); rerender();
  }));
  return body;
}

function renderNote(t, rerender) {
  const body = el("div", "chr-body");
  body.appendChild(editable(el("div", "chr-value chr-note"), t.value, (v) => {
    store.setValue(t.id, v); rerender();
  }, { multiline: true, placeholder: "Click to write…" }));
  return body;
}

function renderNumber(t, rerender) {
  const body = el("div", "chr-body chr-inline");
  body.appendChild(editable(el("span", "chr-value chr-num"), t.value, (v) => {
    store.setValue(t.id, num(v, t.value)); rerender();
  }));
  if (t.config.unit) body.appendChild(el("span", "chr-unit", t.config.unit));
  return body;
}

function renderPercent(t, rerender) {
  const body = el("div", "chr-body");
  const row = el("div", "chr-inline");
  row.appendChild(editable(el("span", "chr-value chr-num"), t.value, (v) => {
    store.setValue(t.id, Math.max(0, Math.min(100, num(v, t.value)))); rerender();
  }));
  row.appendChild(el("span", "chr-unit", "%"));
  const bar = el("div", "chr-bar");
  const fill = el("div", "chr-bar-fill");
  fill.style.width = `${Math.max(0, Math.min(100, num(t.value)))}%`;
  bar.appendChild(fill);
  body.append(row, bar);
  return body;
}

function renderProgress(t, rerender) {
  const v = t.value ?? { current: 0, max: t.config.max ?? 100 };
  const body = el("div", "chr-body");
  const row = el("div", "chr-inline");
  row.appendChild(editable(el("span", "chr-value chr-num"), v.current, (nv) => {
    store.setValue(t.id, { ...v, current: num(nv, v.current) }); rerender();
  }));
  row.appendChild(el("span", "chr-unit", "/"));
  row.appendChild(editable(el("span", "chr-value chr-num"), v.max, (nv) => {
    store.setValue(t.id, { ...v, max: num(nv, v.max) }); rerender();
  }));
  const bar = el("div", "chr-bar");
  const fill = el("div", "chr-bar-fill");
  fill.style.width = `${v.max > 0 ? Math.max(0, Math.min(100, (v.current / v.max) * 100)) : 0}%`;
  bar.appendChild(fill);
  body.append(row, bar);
  return body;
}

function renderList(t, rerender) {
  const body = el("div", "chr-body");
  const items = Array.isArray(t.value) ? t.value : [];

  items.forEach((item, i) => {
    const row = el("div", "chr-list-item");
    row.appendChild(editable(el("span", "chr-value"), item, (v) => {
      const copy = [...items];
      if (v.trim() === "") copy.splice(i, 1); else copy[i] = v;
      store.setValue(t.id, copy); rerender();
    }));
    const del = el("button", "chr-x", "×");
    del.title = "Remove";
    del.addEventListener("click", () => {
      store.setValue(t.id, items.filter((_, j) => j !== i)); rerender();
    });
    row.appendChild(del);
    body.appendChild(row);
  });

  body.appendChild(addRow("+ add", (v) => {
    store.setValue(t.id, [...items, v]); rerender();
  }));
  return body;
}

function renderStats(t, rerender) {
  const body = el("div", "chr-body chr-stats");
  const stats = Array.isArray(t.value) ? t.value : [];

  stats.forEach((stat, i) => {
    const row = el("div", "chr-stat-row");
    row.appendChild(editable(el("span", "chr-stat-name"), stat.name, (v) => {
      const copy = structuredClone(stats);
      if (v.trim() === "") copy.splice(i, 1); else copy[i].name = v;
      store.setValue(t.id, copy); rerender();
    }));
    const valWrap = el("span", "chr-inline");
    valWrap.appendChild(editable(el("span", "chr-value chr-num"), stat.value, (v) => {
      const copy = structuredClone(stats);
      copy[i].value = v.trim() === "" ? "" : (Number.isFinite(parseFloat(v)) ? parseFloat(v) : v);
      store.setValue(t.id, copy); rerender();
    }));
    if (stat.max !== undefined && stat.max !== "") {
      valWrap.appendChild(el("span", "chr-unit", "/"));
      valWrap.appendChild(editable(el("span", "chr-value chr-num"), stat.max, (v) => {
        const copy = structuredClone(stats);
        copy[i].max = v.trim() === "" ? undefined : num(v, stat.max);
        store.setValue(t.id, copy); rerender();
      }));
    }
    const del = el("button", "chr-x", "×");
    del.addEventListener("click", () => {
      store.setValue(t.id, stats.filter((_, j) => j !== i)); rerender();
    });
    row.append(valWrap, del);
    body.appendChild(row);
  });

  const actions = el("div", "chr-inline");
  actions.appendChild(addRow("+ stat", (v) => {
    store.setValue(t.id, [...stats, { name: v, value: 0 }]); rerender();
  }));
  actions.appendChild(addRow("+ stat with max", (v) => {
    store.setValue(t.id, [...stats, { name: v, value: 0, max: 100 }]); rerender();
  }));
  body.appendChild(actions);
  return body;
}

/** Format a signed integer: +15, -8, 0. */
function fmtInt(n) {
  const x = Number(n) || 0;
  return x > 0 ? `+${x}` : String(x);
}

function renderTable(t, rerender) {
  const body = el("div", "chr-body");
  const v = t.value ?? { rows: [] };
  const columns = (t.config.columns ?? []).map(normCol);

  /** Render one field row (shared column or a character's private extra). */
  function fieldRow(row, ri, col, isExtra) {
    const field = el("div", "chr-field");
    field.appendChild(el("span", "chr-field-label", col.name));
    const cur = row.fields?.[col.name];

    if (cur === null && !isExtra) {
      const off = el("span", "chr-value chr-empty", "(off)");
      off.title = "Disabled for this character — click to re-enable";
      off.addEventListener("click", () => {
        const copy = structuredClone(v);
        copy.rows[ri].fields[col.name] = "";
        store.setValue(t.id, copy); rerender();
      });
      field.appendChild(off);
      return field;
    }

    const shown = col.kind === "int" ? fmtInt(cur ?? 0) : (cur ?? "");
    field.appendChild(editable(el("span", "chr-value" + (col.kind === "int" ? " chr-num" : "")), shown, (nv) => {
      const copy = structuredClone(v);
      copy.rows[ri].fields ??= {};
      copy.rows[ri].fields[col.name] = col.kind === "int"
        ? (parseInt(String(nv).replace(/[^-\d]/g, ""), 10) || 0)
        : nv;
      store.setValue(t.id, copy); rerender();
    }));

    if (isExtra) {
      const delX = el("button", "chr-x", "×");
      delX.title = `Remove "${col.name}" from ${row.name} only`;
      delX.addEventListener("click", () => {
        const copy = structuredClone(v);
        copy.rows[ri].extraCols = (copy.rows[ri].extraCols ?? []).filter(
          (cc) => (typeof cc === "string" ? cc : cc.name) !== col.name);
        if (copy.rows[ri].fields) delete copy.rows[ri].fields[col.name];
        store.setValue(t.id, copy); rerender();
      });
      field.appendChild(delX);
    } else {
      const off = el("button", "chr-x", "⊘");
      off.title = `Disable "${col.name}" for ${row.name} only`;
      off.addEventListener("click", () => {
        const copy = structuredClone(v);
        copy.rows[ri].fields ??= {};
        copy.rows[ri].fields[col.name] = null;
        store.setValue(t.id, copy); rerender();
      });
      field.appendChild(off);
    }
    return field;
  }

  v.rows.forEach((row, ri) => {
    const card = el("div", "chr-row-card" + (row.present === false ? " chr-absent" : ""));
    const head = el("div", "chr-row-head");

    const present = el("button", "chr-present", row.present === false ? "○" : "●");
    present.title = row.present === false ? "Absent — click to mark present" : "Present — click to mark absent";
    present.addEventListener("click", () => {
      const copy = structuredClone(v);
      copy.rows[ri].present = row.present === false;
      store.setValue(t.id, copy); rerender();
    });

    const name = editable(el("span", "chr-row-name"), row.name, (nv) => {
      const copy = structuredClone(v);
      if (nv.trim() === "") copy.rows.splice(ri, 1); else copy.rows[ri].name = nv;
      store.setValue(t.id, copy); rerender();
    });

    const rowGen = el("button", "chr-icon chr-gen", "↻");
    rowGen.title = `Update only ${row.name} from the recent scene`;
    rowGen.addEventListener("click", (e) => {
      e.stopPropagation();
      emit("run-gen", () => updateTableRow(t, row.name, (label) => emit("gen-progress", label)));
    });

    const rowAutoOn = row.autoUpdate !== false;
    const rowAuto = el("button", "chr-icon", "🔁");
    rowAuto.classList.add(rowAutoOn ? "chr-gen" : "chr-dim");
    rowAuto.title = rowAutoOn
      ? `${row.name} IS updated by the 🔁 auto pass — click to skip them`
      : `${row.name} is SKIPPED by the 🔁 auto pass — click to include them`;
    rowAuto.addEventListener("click", (e) => {
      e.stopPropagation();
      const copy = structuredClone(v);
      copy.rows[ri].autoUpdate = !rowAutoOn;
      store.setValue(t.id, copy); rerender();
    });

    const del = el("button", "chr-x", "×");
    del.title = "Remove character";
    del.addEventListener("click", () => {
      const copy = structuredClone(v);
      copy.rows.splice(ri, 1);
      store.setValue(t.id, copy); rerender();
    });

    head.append(present, name, rowGen, rowAuto, del);
    card.appendChild(head);

    // Shared table columns, then this character's private fields.
    for (const col of columns) card.appendChild(fieldRow(row, ri, col, false));
    for (const col of (row.extraCols ?? []).map(normCol)) card.appendChild(fieldRow(row, ri, col, true));

    // "+ field" — a column that exists ONLY on this character.
    card.appendChild(addRow("+ field", (fname) => {
      const copy = structuredClone(v);
      copy.rows[ri].extraCols ??= [];
      if (!copy.rows[ri].extraCols.some((cc) => (typeof cc === "string" ? cc : cc.name) === fname) &&
          !columns.some((cc) => cc.name === fname)) {
        copy.rows[ri].extraCols.push({ name: fname, kind: "text" });
      }
      store.setValue(t.id, copy); rerender();
    }));

    body.appendChild(card);
  });

  const actions = el("div", "chr-inline");
  actions.appendChild(addRow("+ character", (name) => {
    const copy = structuredClone(v);
    copy.rows.push({ name, present: true, fields: {} });
    store.setValue(t.id, copy); rerender();
  }));
  actions.appendChild(addRow("+ column", (col) => {
    store.updateTracker(t.id, { config: { columns: [...columns, { name: col, kind: "text" }] } });
    rerender();
  }));
  body.appendChild(actions);

  // Column chips: click to cycle text ↔ ± (signed number), × to delete table-wide.
  if (columns.length) {
    const chips = el("div", "chr-inline chr-col-chips");
    for (const col of columns) {
      const chip = el("span", "chr-col-chip");
      const label = el("span", "", col.kind === "int" ? `${col.name} ±` : col.name);
      label.title = col.kind === "int"
        ? "Signed-number column (±). Click to make it a text column."
        : "Text column. Click to make it a signed-number (±) column — great for Relationship.";
      label.addEventListener("click", () => {
        const next = columns.map((cc) => cc.name === col.name
          ? { ...cc, kind: cc.kind === "int" ? "text" : "int" } : cc);
        store.updateTracker(t.id, { config: { columns: next } });
        rerender();
      });
      const del = el("button", "chr-x", "×");
      del.title = `Delete column "${col.name}" from every character`;
      del.addEventListener("click", () => {
        if (!confirm(`Delete column "${col.name}" from every character?`)) return;
        store.updateTracker(t.id, { config: { columns: columns.filter((cc) => cc.name !== col.name) } });
        const copy = structuredClone(v);
        for (const r of copy.rows) if (r.fields) delete r.fields[col.name];
        store.setValue(t.id, copy);
        rerender();
      });
      chip.append(label, del);
      chips.appendChild(chip);
    }
    body.appendChild(chips);
  }
  return body;
}

/** A "+ something" button that turns into an input. */
function addRow(label, onCommit) {
  const btn = el("button", "chr-add", label);
  btn.addEventListener("click", () => {
    const input = el("input", "chr-edit-input");
    input.type = "text";
    input.placeholder = label.replace("+ ", "");
    btn.replaceWith(input);
    input.focus();
    const done = () => {
      const v = input.value.trim();
      input.replaceWith(btn);
      if (v) onCommit(v);
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") input.blur();
      if (e.key === "Escape") { input.value = ""; input.blur(); }
      e.stopPropagation();
    });
    input.addEventListener("blur", done);
  });
  return btn;
}

export const RENDERERS = {
  text: renderText,
  number: renderNumber,
  percent: renderPercent,
  progress: renderProgress,
  list: renderList,
  note: renderNote,
  stats: renderStats,
  table: renderTable,
};
