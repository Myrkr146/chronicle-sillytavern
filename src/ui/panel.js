/**
 * CHRONICLE — src/ui/panel.js
 * -----------------------------------------------------------
 * The panel itself: a floating column on the right side of ST.
 * Header (title, presets, add, close) + one card per tracker.
 * A launcher button lives in the wand (Extensions) menu.
 */

import * as store from "../store.js";
import { settingsRoot, saveSettings } from "../ctx.js";
import { RENDERERS, el } from "./cards.js";
import { openTrackerDialog } from "./dialog.js";
import { openBriefingDialog } from "./briefingDialog.js";
import { updateTracker, updateAll } from "../generate.js";
import { genSettings } from "./settingsTab.js";
import { on, emit } from "../bus.js";

let busy = false;

let panel = null;

export function mount() {
  addLauncher();
  panel = el("div", "chr-panel");
  panel.id = "chronicle-panel";
  panel.classList.toggle("chr-hidden", !settingsRoot().panelOpen);
  applyWidth(genSettings().panelWidth);
  addResizeHandle();
  document.body.appendChild(panel);
  applyEnabled(genSettings().enabled);
  on("width-changed", applyWidth);
  on("scale-changed", applyScale);
  applyScale(genSettings().uiScale ?? 13);
  on("run-gen", (task) => runGeneration(task));
  on("gen-progress", (label) => setProgress(label));
  on("enabled-changed", applyEnabled);
  on("open-panel", () => { if (genSettings().enabled) toggle(true); });
  render();
}

function applyWidth(px) {
  if (panel) panel.style.width = `${px}px`;
}

function applyScale(px) {
  if (panel) panel.style.fontSize = `${px}px`;
}

/** Master switch: hides panel + launcher when off. */
export function applyEnabled(enabled) {
  document.getElementById("chronicle-launcher")?.classList.toggle("chr-hidden", !enabled);
  document.querySelector(".chr-fab")?.classList.toggle("chr-hidden", !enabled);
  if (!enabled) panel?.classList.add("chr-hidden");
  else panel?.classList.toggle("chr-hidden", !settingsRoot().panelOpen);
  // Belt & braces: the Codex obeys the master switch directly.
  document.getElementById("chronicle-codex-launcher")?.classList.toggle("chr-hidden", !enabled);
  if (!enabled) document.getElementById("chr-codex-panel")?.classList.add("chr-hidden");
}

/** Drag the panel's left edge to resize; width is remembered. */
function addResizeHandle() {
  const handle = el("div", "chr-resize");
  handle.title = "Drag to resize";
  handle.addEventListener("mousedown", (e) => {
    e.preventDefault();
    const move = (ev) => {
      const w = Math.max(260, Math.min(700, window.innerWidth - ev.clientX));
      applyWidth(w);
    };
    const up = (ev) => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
      const w = Math.max(260, Math.min(700, window.innerWidth - ev.clientX));
      genSettings().panelWidth = w;
      saveSettings();
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  });
  panel.appendChild(handle);
}

export function toggle(force) {
  const open = force ?? panel.classList.contains("chr-hidden");
  panel.classList.toggle("chr-hidden", !open);
  settingsRoot().panelOpen = open;
  saveSettings();
  if (open) render();
}

/** Launcher inside ST's wand / extensions menu (with fallback). */
function addLauncher() {
  const menu = document.getElementById("extensionsMenu");
  const item = el("div", "list-group-item flex-container flexGap5 interactable");
  item.id = "chronicle-launcher";
  item.innerHTML = `<div class="fa-solid fa-scroll extensionsMenuExtensionButton"></div><span>Chronicle</span>`;
  item.addEventListener("click", () => toggle());
  if (menu) {
    menu.appendChild(item);
  } else {
    // Fallback: small floating button if the wand menu isn't found.
    const fab = el("button", "chr-fab", "📜");
    fab.title = "Chronicle";
    fab.addEventListener("click", () => toggle());
    document.body.appendChild(fab);
  }
}

/** Re-render the whole panel. Cheap at this scale; keeps code simple. */
export function render() {
  if (!panel) return;
  panel.replaceChildren();

  // ---------- header ----------
  const head = el("div", "chr-head");
  head.appendChild(el("span", "chr-title", "Chronicle"));

  const genAllBtn = iconBtn("\u27f3", "Update all trackers from the recent scene (one tiny AI call per field)");
  genAllBtn.classList.add("chr-gen");
  genAllBtn.addEventListener("click", () => runGeneration(() => updateAll(setProgress)));

  const auto = genSettings().gen?.autoUpdate ?? false;
  const autoBtn = iconBtn("🔁", auto
    ? "Auto-update is ON — after every AI reply, trackers with ↻ enabled update themselves. Click to turn off."
    : "Auto-update is OFF — click to update trackers automatically after every AI reply.");
  autoBtn.classList.add(auto ? "chr-gen" : "chr-dim");
  autoBtn.addEventListener("click", () => {
    genSettings().gen.autoUpdate = !auto;
    saveSettings();
    render();
  });

  const briefBtn = iconBtn("👁", "Briefing — see exactly what the AI reads + injection settings");
  briefBtn.addEventListener("click", openBriefingDialog);

  const presetBtn = iconBtn("💾", "Presets — save or load a tracker set");
  presetBtn.addEventListener("click", (e) => { e.stopPropagation(); presetMenu(presetBtn); });

  const addBtn = iconBtn("＋", "Add tracker");
  addBtn.addEventListener("click", () => openTrackerDialog(null, render));

  const closeBtn = iconBtn("✕", "Close panel");
  closeBtn.addEventListener("click", () => toggle(false));

  head.append(genAllBtn, autoBtn, briefBtn, presetBtn, addBtn, closeBtn);
  panel.appendChild(head);

  // ---------- progress line ----------
  const prog = el("div", "chr-progress chr-hidden");
  prog.id = "chr-progress";
  panel.appendChild(prog);

  // ---------- body ----------
  const body = el("div", "chr-panel-body");
  panel.appendChild(body);

  const items = store.trackers();
  if (store.state() === null) {
    body.appendChild(el("p", "chr-hint", "Open a chat to start tracking."));
    return;
  }
  if (!items.length) {
    body.appendChild(el("p", "chr-hint", "No trackers. Press ＋ to add one, or 💾 to load a preset."));
    return;
  }

  for (const t of items) body.appendChild(card(t));
}

/* ---------- one tracker card ---------- */

function card(t) {
  const cardEl = el("div", "chr-card");

  const head = el("div", "chr-card-head");
  const name = el("span", "chr-card-name", t.name);
  name.title = "Click to edit this tracker";
  name.addEventListener("click", () => openTrackerDialog(t, render));

  const gen = iconBtn("\u21bb", `Update "${t.name}" from the recent scene`);
  gen.classList.add("chr-gen");
  if (!t.aiCanUpdate) gen.classList.add("chr-hidden");
  gen.addEventListener("click", () => runGeneration(() => updateTracker(t, setProgress)));

  const autoOn = t.autoUpdate !== false;
  const autoTog = iconBtn("🔁", autoOn
    ? `"${t.name}" IS updated by the auto pass after replies — click to skip it`
    : `"${t.name}" is SKIPPED by the auto pass — click to include it`);
  autoTog.classList.add(autoOn ? "chr-gen" : "chr-dim");
  if (!t.aiCanUpdate) autoTog.classList.add("chr-hidden");
  autoTog.addEventListener("click", () => {
    store.updateTracker(t.id, { autoUpdate: !autoOn });
    render();
  });

  const send = iconBtn(t.sendToAI ? "👁" : "🚫", t.sendToAI
    ? "Sent to the AI — click to exclude" : "NOT sent to the AI — click to include");
  send.classList.toggle("chr-dim", !t.sendToAI);
  send.addEventListener("click", () => {
    store.updateTracker(t.id, { sendToAI: !t.sendToAI });
    render();
  });

  const up = iconBtn("↑", "Move up");
  up.addEventListener("click", () => { store.moveTracker(t.id, -1); render(); });
  const down = iconBtn("↓", "Move down");
  down.addEventListener("click", () => { store.moveTracker(t.id, +1); render(); });

  const del = iconBtn("🗑", "Delete tracker");
  del.addEventListener("click", () => {
    if (confirm(`Delete tracker "${t.name}"?`)) { store.removeTracker(t.id); render(); }
  });

  head.append(name, gen, autoTog, send, up, down, del);
  cardEl.appendChild(head);

  const renderType = RENDERERS[t.type];
  cardEl.appendChild(renderType
    ? renderType(t, render)
    : el("p", "chr-hint", `Unknown tracker type: ${t.type}`));
  return cardEl;
}

/* ---------- presets menu ---------- */

function presetMenu(anchor) {
  document.getElementById("chr-preset-menu")?.remove();
  const menu = el("div", "chr-menu");
  menu.id = "chr-preset-menu";

  const saveItem = el("div", "chr-menu-item", "Save current set as preset…");
  saveItem.addEventListener("click", () => {
    const name = prompt("Preset name (e.g. Big RPG, Modern Life):");
    if (name?.trim()) store.savePreset(name.trim());
    menu.remove();
  });
  menu.appendChild(saveItem);

  const names = store.listPresets();
  if (names.length) menu.appendChild(el("div", "chr-menu-sep"));
  for (const n of names) {
    const row = el("div", "chr-menu-item");
    const load = el("span", "", `Load: ${n}`);
    load.style.flex = "1";
    load.addEventListener("click", () => {
      if (confirm(`Replace this chat's trackers AND Codex with preset "${n}"?`)) {
        store.loadPreset(n);
        render();
        emit("codex-render");
      }
      menu.remove();
    });
    const del = el("button", "chr-x", "×");
    del.title = "Delete preset";
    del.addEventListener("click", (e) => {
      e.stopPropagation();
      if (confirm(`Delete preset "${n}"?`)) { store.deletePreset(n); menu.remove(); presetMenu(anchor); }
    });
    row.append(load, del);
    menu.appendChild(row);
  }

  const rect = anchor.getBoundingClientRect();
  menu.style.top = `${rect.bottom + 4}px`;
  menu.style.right = `${window.innerWidth - rect.right}px`;
  document.body.appendChild(menu);

  setTimeout(() => document.addEventListener("click", () => menu.remove(), { once: true }), 0);
}

function iconBtn(icon, title) {
  const b = el("button", "chr-icon", icon);
  b.title = title;
  return b;
}

/* ---------- generation plumbing ---------- */

function setProgress(label) {
  const prog = document.getElementById("chr-progress");
  if (!prog) return;
  prog.classList.remove("chr-hidden");
  prog.textContent = `\u21bb ${label}\u2026`;
}

async function runGeneration(task) {
  if (busy) return;
  busy = true;
  panel.classList.add("chr-busy");
  try {
    await task();
  } catch (err) {
    console.error("[Chronicle] generation failed:", err);
    const prog = document.getElementById("chr-progress");
    if (prog) {
      prog.classList.remove("chr-hidden");
      prog.textContent = "\u26a0 generation failed \u2014 is the API connected? (see console)";
      setTimeout(() => prog.classList.add("chr-hidden"), 6000);
    }
  } finally {
    busy = false;
    panel.classList.remove("chr-busy");
    document.getElementById("chr-progress")?.classList.add("chr-hidden");
    render();
    emit("codex-render"); // presence discovery can register Codex people
  }
}
