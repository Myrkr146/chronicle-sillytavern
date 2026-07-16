/**
 * CHRONICLE — src/ui/dialog.js
 * -----------------------------------------------------------
 * The "+ Add tracker" / edit-tracker dialog. Three questions:
 * name, type, options. Nothing more.
 */

import { TYPES } from "../schema.js";
import * as store from "../store.js";
import { el } from "./cards.js";

export function openTrackerDialog(existing, onDone) {
  document.getElementById("chr-dialog")?.remove();

  const overlay = el("div", "chr-overlay");
  overlay.id = "chr-dialog";
  const box = el("div", "chr-dialog");
  box.appendChild(el("h3", "chr-dialog-title", existing ? "Edit tracker" : "Add tracker"));

  // --- name
  const nameField = field("Name");
  const nameInput = el("input", "chr-input");
  nameInput.type = "text";
  nameInput.placeholder = "Corruption, Money, Schedule…";
  nameInput.value = existing?.name ?? "";
  nameField.appendChild(nameInput);
  box.appendChild(nameField);

  // --- type
  const typeField = field("Type");
  const typeSelect = el("select", "chr-input");
  for (const [key, meta] of Object.entries(TYPES)) {
    const opt = el("option", "", meta.label);
    opt.value = key;
    typeSelect.appendChild(opt);
  }
  typeSelect.value = existing?.type ?? "text";
  typeSelect.disabled = !!existing; // changing type would orphan the value
  typeField.appendChild(typeSelect);
  box.appendChild(typeField);

  // --- per-type options
  const opts = el("div");
  box.appendChild(opts);

  const unitInput = el("input", "chr-input");
  unitInput.type = "text"; unitInput.placeholder = "g, $, km…";
  unitInput.value = existing?.config?.unit ?? "";

  const maxInput = el("input", "chr-input");
  maxInput.type = "number"; maxInput.value = existing?.config?.max ?? 100;

  const hintInput = el("textarea", "chr-input");
  hintInput.rows = 2;
  hintInput.placeholder = "e.g. Use this world's calendar \u00b7 24-hour clock \u00b7 This inventory may contain: \u2026";
  hintInput.value = existing?.config?.genHint ?? "";

  const subjectInput = el("input", "chr-input");
  subjectInput.type = "text";
  subjectInput.placeholder = "{{user}}, {{char}}, an NPC, a game system\u2026";
  subjectInput.value = existing?.config?.subject ?? "";

  const keepInput = el("input", "chr-input");
  keepInput.type = "number"; keepInput.min = 0;
  keepInput.value = existing?.config?.keepLast ?? 0;

  function renderOpts() {
    opts.replaceChildren();
    const type = typeSelect.value;
    if (type === "number") opts.appendChild(wrap("Unit (optional)", unitInput));
    if (type === "progress") opts.appendChild(wrap("Default max", maxInput));
    if (type === "list") opts.appendChild(wrap("Keep only last N items (0 = keep all)", keepInput));
    if (type !== "table") opts.appendChild(wrap("Belongs to / about (optional \u2014 who or what this tracks)", subjectInput));
    opts.appendChild(wrap("AI guidance (optional \u2014 extra rules for the \u21bb question)", hintInput));
    if (type === "table" && !existing) {
      opts.appendChild(el("p", "chr-hint",
        "Columns start as Appearance / Demeanor / Relationship / Thoughts — add or remove them on the card."));
    }
  }
  typeSelect.addEventListener("change", renderOpts);
  renderOpts();

  // --- toggles
  const sendToggle = toggle("Send to AI", existing?.sendToAI ?? true);
  const aiToggle = toggle("AI can update (\u21bb buttons)", existing?.aiCanUpdate ?? true);
  box.append(sendToggle.row, aiToggle.row);

  // --- actions
  const actions = el("div", "chr-dialog-actions");
  const save = el("button", "chr-btn chr-primary", existing ? "Save" : "Add");
  const cancel = el("button", "chr-btn", "Cancel");
  actions.append(save, cancel);
  box.appendChild(actions);

  save.addEventListener("click", () => {
    const name = nameInput.value.trim();
    if (!name) { nameInput.focus(); return; }
    const config = {
      subject: subjectInput.value.trim(),
      genHint: hintInput.value.trim(),
      unit: unitInput.value.trim(),
      max: parseFloat(maxInput.value) || 100,
      keepLast: Math.max(0, parseInt(keepInput.value, 10) || 0),
      columns: existing?.config?.columns
        ?? (typeSelect.value === "table"
            ? ["Appearance", "Demeanor", "Relationship", "Thoughts"] : []),
    };
    if (existing) {
      store.updateTracker(existing.id, {
        name, sendToAI: sendToggle.input.checked, aiCanUpdate: aiToggle.input.checked, config,
      });
    } else {
      const t = store.addTracker(name, typeSelect.value, config);
      store.updateTracker(t.id, {
        sendToAI: sendToggle.input.checked, aiCanUpdate: aiToggle.input.checked,
      });
    }
    overlay.remove();
    onDone();
  });
  cancel.addEventListener("click", () => overlay.remove());
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });

  overlay.appendChild(box);
  document.body.appendChild(overlay);
  nameInput.focus();
}

/* ---------- little builders ---------- */

function field(labelText) {
  const wrapEl = el("label", "chr-field-block");
  wrapEl.appendChild(el("span", "chr-label", labelText));
  return wrapEl;
}

function wrap(labelText, input) {
  const f = field(labelText);
  f.appendChild(input);
  return f;
}

function toggle(labelText, checked) {
  const row = el("label", "chr-toggle");
  const input = el("input");
  input.type = "checkbox";
  input.checked = checked;
  row.append(input, el("span", "", labelText));
  return { row, input };
}
