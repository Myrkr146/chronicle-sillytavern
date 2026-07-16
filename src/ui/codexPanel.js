/**
 * CHRONICLE — src/ui/codexPanel.js (v1.0)
 * -----------------------------------------------------------
 * The Codex: a left-docked panel mirroring the Chronicle panel.
 * Built-in sections: World (locations) and People. Plus any
 * number of USER-MADE sections ("{{user}} house"), each holding
 * a tree of entries (rooms → contents…).
 *
 * Every section and entry follows the house rules:
 * ↻ AI update · 🔁 auto after replies · 👁 send to AI ·
 * ↑↓ reorder · 🗑 delete · ＋ add inside.
 */

import { el } from "./cards.js";
import * as cx from "../codex.js";
import { on, emit } from "../bus.js";
import { ctx, settingsRoot, saveSettings } from "../ctx.js";
import {
  discoverLocations, discoverPeople, updateLocationDesc,
  updatePersonDesc, updateEntryDesc, updateSectionEntries,
} from "../generate.js";

let panel = null;
let editingLocation = null;
let editingPerson = null;
let editingEntry = null;

function cfg() {
  const root = settingsRoot();
  root.codex ??= {};
  root.codex.open ??= false;
  root.codex.worldOpen ??= true;
  root.codex.peopleOpen ??= true;
  return root.codex;
}

const runGen = (task) => emit("run-gen", task);
const prog = (label) => emit("gen-progress", label);

/* ==================== mount / toggle ==================== */

export function mountCodexStrip() {
  const menu = document.getElementById("extensionsMenu");
  const item = document.createElement("div");
  item.className = "list-group-item flex-container flexGap5 interactable";
  item.id = "chronicle-codex-launcher";
  item.innerHTML = `<div class="fa-solid fa-map extensionsMenuExtensionButton"></div><span>Codex</span>`;
  item.addEventListener("click", () => toggle());
  if (menu) {
    menu.appendChild(item);
  } else {
    const fab = el("button", "chr-fab", "📍");
    fab.id = "chronicle-codex-launcher";
    fab.style.bottom = "116px";
    fab.title = "Codex";
    fab.addEventListener("click", () => toggle());
    document.body.appendChild(fab);
  }

  panel = el("div", "chr-codex-panel");
  panel.id = "chr-codex-panel";
  document.body.appendChild(panel);

  applyState();
  applyScale(settingsRoot().uiScale ?? 13);

  on("scale-changed", applyScale);
  on("enabled-changed", () => applyState());
  on("open-codex", () => toggle(true));
  on("codex-render", () => render());
}

function applyScale(px) {
  if (panel) panel.style.fontSize = `${px}px`;
}

export function toggle(force) {
  const enabled = settingsRoot().enabled ?? true;
  cfg().open = enabled && (force ?? !cfg().open);
  saveSettings();
  applyState();
}

function applyState() {
  const enabled = settingsRoot().enabled ?? true;
  const open = cfg().open && enabled;
  panel?.classList.toggle("chr-hidden", !open);
  document.getElementById("chronicle-codex-launcher")
    ?.classList.toggle("chr-hidden", !enabled);
  if (open) render();
}

/* ==================== render ==================== */

export function render() {
  if (!panel || panel.classList.contains("chr-hidden")) return;
  try {
    renderInner();
  } catch (err) {
    console.error("[Chronicle] codex render crashed:", err);
    panel.replaceChildren();
    const msg = el("p", "chr-hint");
    msg.style.color = "#d06a5f";
    msg.style.padding = "12px";
    msg.textContent = `Codex crashed: ${err?.message ?? err}\n(screenshot this + F12 console for the fix)`;
    panel.appendChild(msg);
  }
}

function renderInner() {
  panel.replaceChildren();

  const head = el("div", "chr-head");
  head.appendChild(el("span", "chr-title", "Codex"));

  const addSec = iconBtn("＋", "Make a new panel/section (e.g. Home, Quests, Factions…)");
  addSec.addEventListener("click", () => {
    const n = prompt("New section name:");
    if (n?.trim()) { cx.addSection(n.trim()); emit("changed"); render(); }
  });

  const close = iconBtn("✕", "Close panel");
  close.addEventListener("click", () => toggle(false));
  head.append(addSec, close);
  panel.appendChild(head);

  const body = el("div", "chr-panel-body");
  panel.appendChild(body);

  if (!cx.codex()) {
    body.appendChild(el("p", "chr-hint", "Open a chat to build its world."));
    return;
  }

  body.appendChild(worldSection());
  body.appendChild(peopleSection());
  for (const s of cx.sections()) body.appendChild(customSection(s));
}

/* ---------- shared section shell ---------- */

function sectionShell(title, isOpen, onToggleOpen, headButtons) {
  const wrap = el("div", "chr-codex-section");
  const head = el("div", "chr-codex-sec-head");

  const caret = el("span", "chr-codex-caret", isOpen ? "▾" : "▸");
  const name = el("span", "chr-codex-sec-title", title);
  head.append(caret, name);
  head.addEventListener("click", onToggleOpen);

  for (const b of headButtons) {
    b.addEventListener("click", (e) => e.stopPropagation());
    head.appendChild(b);
  }
  wrap.appendChild(head);
  return { wrap, head };
}

function iconBtn(icon, title) {
  const b = el("button", "chr-icon", icon);
  b.title = title;
  return b;
}

function eyeBtn(onState, title, onClick) {
  const b = iconBtn(onState ? "👁" : "🚫", title);
  b.classList.toggle("chr-dim", !onState);
  b.addEventListener("click", onClick);
  return b;
}

function autoBtn(onState, title, onClick) {
  const b = iconBtn("🔁", title);
  b.classList.add(onState ? "chr-gen" : "chr-dim");
  b.addEventListener("click", onClick);
  return b;
}

/* ==================== WORLD ==================== */

const STATUS_NEXT = { visited: "known", known: "unknown", unknown: "visited" };
const STATUS_ICON = { visited: "✓", known: "•", unknown: "?" };

function worldSection() {
  const m = cx.meta();
  const gen = iconBtn("↻", "Scan the recent scene for new places (adds, never deletes)");
  gen.classList.add("chr-gen");
  gen.addEventListener("click", () => runGen(async () => { await discoverLocations(prog); emit("codex-render"); }));

  const auto = autoBtn(m.worldAuto,
    m.worldAuto ? "World auto-discovery is ON after replies — click to turn off"
                : "World auto-discovery is OFF — click to scan for new places after every reply",
    () => { cx.setMeta({ worldAuto: !m.worldAuto }); render(); });

  const eye = eyeBtn(m.worldSend,
    m.worldSend ? "Current location IS sent to the AI — click to exclude"
                : "Current location NOT sent — click to include",
    () => { cx.setMeta({ worldSend: !m.worldSend }); emit("changed"); render(); });

  const add = iconBtn("＋", "Add a top-level location");
  add.addEventListener("click", () => {
    const n = prompt("New location name:");
    if (n?.trim()) { cx.addLocation(n.trim(), null); emit("changed"); render(); }
  });

  const { wrap } = sectionShell("World", cfg().worldOpen,
    () => { cfg().worldOpen = !cfg().worldOpen; saveSettings(); render(); },
    [gen, auto, eye, add]);

  if (!cfg().worldOpen) return wrap;
  const list = el("div", "chr-codex-list");
  wrap.appendChild(list);

  const tree = cx.locationTree();
  if (!tree.length) {
    list.appendChild(el("p", "chr-hint",
      "★ we are here · ✓ visited · • known · ? unknown. Places never disappear. ↻ scans the scene for new ones."));
    return wrap;
  }

  for (const loc of tree) {
    const row = el("div", "chr-codex-row");
    row.style.paddingLeft = `${loc.depth * 16}px`;

    const star = iconBtn(loc.current ? "★" : "☆",
      loc.current ? "We are here — click to unset" : "Set as current location");
    star.classList.toggle("chr-gen", loc.current);
    star.addEventListener("click", () => {
      cx.setCurrentLocation(loc.current ? null : loc.id);
      emit("changed"); render();
    });

    const status = iconBtn(STATUS_ICON[loc.status] ?? "•", `Status: ${loc.status} — click to cycle`);
    status.addEventListener("click", () => {
      cx.updateLocation(loc.id, { status: STATUS_NEXT[loc.status] ?? "visited" });
      render();
    });

    const name = el("span", "chr-codex-name", loc.name);
    name.title = "Click to edit";
    name.addEventListener("click", () => { editingLocation = editingLocation === loc.id ? null : loc.id; render(); });

    const rowGen = iconBtn("↻", `Write/update ${loc.name}'s description from the scene`);
    rowGen.classList.add("chr-gen");
    rowGen.addEventListener("click", () =>
      runGen(async () => { await updateLocationDesc(loc, prog); emit("changed"); emit("codex-render"); }));

    const eyeL = eyeBtn(loc.sendToAI !== false,
      loc.sendToAI !== false ? `"${loc.name}" IS sent to the AI (map line / when ★) — click to exclude`
                             : `"${loc.name}" NOT sent — click to include`,
      () => { cx.updateLocation(loc.id, { sendToAI: loc.sendToAI === false }); emit("changed"); render(); });

    const addChild = iconBtn("＋", `Add a place inside "${loc.name}"`);
    addChild.addEventListener("click", () => {
      const n = prompt(`New place inside "${loc.name}":`);
      if (n?.trim()) { cx.addLocation(n.trim(), loc.id); emit("changed"); render(); }
    });

    const del = el("button", "chr-x", "×");
    del.title = "Delete (children move up, not lost)";
    del.addEventListener("click", () => {
      if (confirm(`Delete location "${loc.name}"?`)) { cx.removeLocation(loc.id); emit("changed"); render(); }
    });

    row.append(star, status, name, rowGen, eyeL, addChild, del);
    list.appendChild(row);
    if (editingLocation === loc.id) list.appendChild(locationEditor(loc));
  }
  return wrap;
}

function locationEditor(loc) {
  const ed = el("div", "chr-codex-editor");
  const nameIn = el("input", "chr-input");
  nameIn.value = loc.name;
  ed.appendChild(wrapField("Name", nameIn));
  const descIn = el("textarea", "chr-input");
  descIn.rows = 3;
  descIn.value = loc.desc ?? "";
  descIn.placeholder = "What this place is like — sent to the AI whenever ★ current.";
  ed.appendChild(wrapField("Description", descIn));
  ed.appendChild(editorActions(() => {
    cx.updateLocation(loc.id, { name: nameIn.value.trim() || loc.name, desc: descIn.value.trim() });
    editingLocation = null; emit("changed"); render();
  }, () => { editingLocation = null; render(); }));
  return ed;
}

/* ==================== PEOPLE ==================== */

function peopleSection() {
  const m = cx.meta();
  const userName = ctx().name1 || "You";

  const gen = iconBtn("↻", "Scan the recent scene for new people (adds, never deletes)");
  gen.classList.add("chr-gen");
  gen.addEventListener("click", () => runGen(async () => { await discoverPeople(prog); emit("codex-render"); }));

  const auto = autoBtn(m.peopleAuto,
    m.peopleAuto ? "People auto-discovery is ON after replies — click to turn off"
                 : "People auto-discovery is OFF — click to scan for new people after every reply",
    () => { cx.setMeta({ peopleAuto: !m.peopleAuto }); render(); });

  const eye = eyeBtn(m.peopleSend,
    m.peopleSend ? "People (met list, descriptions, routines) ARE sent — click to exclude"
                 : "People NOT sent — click to include",
    () => { cx.setMeta({ peopleSend: !m.peopleSend }); emit("changed"); render(); });

  const add = iconBtn("＋", "Add a person");
  add.addEventListener("click", () => {
    const n = prompt("New person's name:");
    if (n?.trim()) { cx.addPerson(n.trim()); emit("changed"); render(); }
  });

  const { wrap } = sectionShell("People", cfg().peopleOpen,
    () => { cfg().peopleOpen = !cfg().peopleOpen; saveSettings(); render(); },
    [gen, auto, eye, add]);

  if (!cfg().peopleOpen) return wrap;
  const list = el("div", "chr-codex-list");
  wrap.appendChild(list);

  const all = cx.people();
  if (!all.length) {
    list.appendChild(el("p", "chr-hint",
      `✓ = ${userName} has met them — nobody ever asks "have we met?". Present Characters auto-register here.`));
    return wrap;
  }

  for (const p of all) {
    const row = el("div", "chr-codex-row");

    const met = iconBtn(p.met ? "✓" : "?",
      p.met ? `${userName} has met ${p.name} — click to unset`
            : `${userName} has NOT met ${p.name} yet — click to set`);
    met.classList.toggle("chr-gen", p.met);
    met.addEventListener("click", () => { cx.updatePerson(p.id, { met: !p.met }); emit("changed"); render(); });

    const name = el("span", "chr-codex-name", p.name);
    name.title = "Click to edit details & schedule";
    name.addEventListener("click", () => { editingPerson = editingPerson === p.id ? null : p.id; render(); });

    const rowGen = iconBtn("↻", `Write/update ${p.name}'s description from the scene`);
    rowGen.classList.add("chr-gen");
    rowGen.addEventListener("click", () =>
      runGen(async () => { await updatePersonDesc(p, prog); emit("changed"); emit("codex-render"); }));

    const eye = eyeBtn(p.sendToAI,
      p.sendToAI ? "Sent to the AI — click to exclude" : "NOT sent — click to include",
      () => { cx.updatePerson(p.id, { sendToAI: !p.sendToAI }); emit("changed"); render(); });

    const del = el("button", "chr-x", "×");
    del.addEventListener("click", () => {
      if (confirm(`Delete person "${p.name}"?`)) { cx.removePerson(p.id); emit("changed"); render(); }
    });

    row.append(met, name, rowGen, eye, del);
    list.appendChild(row);
    if (editingPerson === p.id) list.appendChild(personEditor(p));
  }
  return wrap;
}

function personEditor(p) {
  const ed = el("div", "chr-codex-editor");
  const descIn = el("textarea", "chr-input");
  descIn.rows = 2;
  descIn.value = p.desc ?? "";
  descIn.placeholder = "Who they are — appearance, role, personality.";
  ed.appendChild(wrapField("Description", descIn));

  const metNoteIn = el("input", "chr-input");
  metNoteIn.value = p.metNote ?? "";
  metNoteIn.placeholder = "e.g. at the tavern, day 2";
  ed.appendChild(wrapField("Where/when you met (optional)", metNoteIn));

  ed.appendChild(el("span", "chr-label", "Schedule (time → activity/place)"));
  const schedWrap = el("div");
  ed.appendChild(schedWrap);
  const schedule = structuredClone(p.schedule ?? []);
  const renderSched = () => {
    schedWrap.replaceChildren();
    schedule.forEach((s, i) => {
      const row = el("div", "chr-sched-row");
      const time = el("input", "chr-input chr-sched-time");
      time.value = s.time; time.placeholder = "06:00";
      time.addEventListener("input", () => (schedule[i].time = time.value));
      const act = el("input", "chr-input");
      act.value = s.activity; act.placeholder = "baking at the bakery";
      act.addEventListener("input", () => (schedule[i].activity = act.value));
      const del = el("button", "chr-x", "×");
      del.addEventListener("click", () => { schedule.splice(i, 1); renderSched(); });
      row.append(time, act, del);
      schedWrap.appendChild(row);
    });
    const addBtn = el("button", "chr-add", "+ schedule entry");
    addBtn.addEventListener("click", () => { schedule.push({ time: "", activity: "" }); renderSched(); });
    schedWrap.appendChild(addBtn);
  };
  renderSched();

  ed.appendChild(editorActions(() => {
    cx.updatePerson(p.id, {
      desc: descIn.value.trim(),
      metNote: metNoteIn.value.trim(),
      schedule: schedule.filter((s) => s.time.trim() || s.activity.trim()),
    });
    editingPerson = null; emit("changed"); render();
  }, () => { editingPerson = null; render(); }));
  return ed;
}

/* ==================== CUSTOM SECTIONS ==================== */

function customSection(s) {
  const isOpen = s.open !== false;

  const gen = iconBtn("↻", `Update every 👁 entry in "${s.name}" from the scene`);
  gen.classList.add("chr-gen");
  gen.addEventListener("click", () =>
    runGen(async () => { await updateSectionEntries(s.id, prog); emit("changed"); emit("codex-render"); }));

  const auto = autoBtn(s.autoUpdate === true,
    s.autoUpdate ? `"${s.name}" IS auto-updated after replies — click to stop`
                 : `"${s.name}" is NOT auto-updated — click to include it after every reply`,
    () => { cx.updateSection(s.id, { autoUpdate: !s.autoUpdate }); render(); });

  const eye = eyeBtn(s.sendToAI !== false,
    s.sendToAI !== false ? `"${s.name}" IS sent to the AI — click to exclude`
                         : `"${s.name}" NOT sent — click to include`,
    () => { cx.updateSection(s.id, { sendToAI: s.sendToAI === false }); emit("changed"); render(); });

  const up = iconBtn("↑", "Move section up");
  up.addEventListener("click", () => { cx.moveSection(s.id, -1); render(); });
  const down = iconBtn("↓", "Move section down");
  down.addEventListener("click", () => { cx.moveSection(s.id, +1); render(); });

  const add = iconBtn("＋", `Add an entry to "${s.name}"`);
  add.addEventListener("click", () => {
    const n = prompt(`New entry in "${s.name}":`);
    if (n?.trim()) { cx.addEntry(s.id, n.trim(), null); emit("changed"); render(); }
  });

  const del = el("button", "chr-x", "🗑");
  del.title = `Delete section "${s.name}" and everything inside`;
  del.addEventListener("click", (e) => {
    e.stopPropagation();
    if (confirm(`Delete "${s.name}" and ALL its entries?`)) { cx.removeSection(s.id); emit("changed"); render(); }
  });

  const { wrap, head } = sectionShell(s.name, isOpen,
    () => { cx.updateSection(s.id, { open: !isOpen }); render(); },
    [gen, auto, eye, up, down, add, del]);

  // Double-click the title to rename.
  head.querySelector?.(".chr-codex-sec-title");
  const title = head.children?.[1];
  if (title) {
    title.title = "Double-click to rename";
    title.addEventListener("dblclick", () => {
      const n = prompt("Rename section:", s.name);
      if (n?.trim()) { cx.updateSection(s.id, { name: n.trim() }); emit("changed"); render(); }
    });
  }

  if (!isOpen) return wrap;
  const list = el("div", "chr-codex-list");
  wrap.appendChild(list);

  const tree = cx.entryTree(s.id);
  if (!tree.length) {
    list.appendChild(el("p", "chr-hint",
      "＋ adds entries; each entry can hold entries of its own (house → rooms → contents…)."));
    return wrap;
  }

  for (const e of tree) {
    const row = el("div", "chr-codex-row");
    row.style.paddingLeft = `${e.depth * 16}px`;

    const name = el("span", "chr-codex-name", e.name + (e.desc ? "" : " —"));
    name.title = e.desc || "Click to edit";
    name.classList.toggle("chr-empty", !e.desc);
    name.addEventListener("click", () => { editingEntry = editingEntry === e.id ? null : e.id; render(); });

    const rowGen = iconBtn("↻", `Update "${e.name}" from the scene`);
    rowGen.classList.add("chr-gen");
    rowGen.addEventListener("click", () =>
      runGen(async () => { await updateEntryDesc(e, prog); emit("changed"); emit("codex-render"); }));

    const eye = eyeBtn(e.sendToAI !== false,
      e.sendToAI !== false ? "Sent to the AI — click to exclude" : "NOT sent — click to include",
      () => { cx.updateEntry(e.id, { sendToAI: e.sendToAI === false }); emit("changed"); render(); });

    const addChild = iconBtn("＋", `Add an entry inside "${e.name}"`);
    addChild.addEventListener("click", () => {
      const n = prompt(`New entry inside "${e.name}":`);
      if (n?.trim()) { cx.addEntry(s.id, n.trim(), e.id); emit("changed"); render(); }
    });

    const upE = iconBtn("↑", "Move up");
    upE.addEventListener("click", () => { cx.moveEntry(e.id, -1); render(); });
    const downE = iconBtn("↓", "Move down");
    downE.addEventListener("click", () => { cx.moveEntry(e.id, +1); render(); });

    const del = el("button", "chr-x", "×");
    del.title = "Delete (children move up, not lost)";
    del.addEventListener("click", () => {
      if (confirm(`Delete entry "${e.name}"?`)) { cx.removeEntry(e.id); emit("changed"); render(); }
    });

    row.append(name, rowGen, eye, addChild, upE, downE, del);
    list.appendChild(row);
    if (editingEntry === e.id) list.appendChild(entryEditor(e));
  }
  return wrap;
}

function entryEditor(e) {
  const ed = el("div", "chr-codex-editor");
  const nameIn = el("input", "chr-input");
  nameIn.value = e.name;
  ed.appendChild(wrapField("Name", nameIn));
  const descIn = el("textarea", "chr-input");
  descIn.rows = 3;
  descIn.value = e.desc ?? "";
  descIn.placeholder = "Contents / state / notes — sent to the AI when 👁.";
  ed.appendChild(wrapField("Content", descIn));
  ed.appendChild(editorActions(() => {
    cx.updateEntry(e.id, { name: nameIn.value.trim() || e.name, desc: descIn.value.trim() });
    editingEntry = null; emit("changed"); render();
  }, () => { editingEntry = null; render(); }));
  return ed;
}

/* ---------- little builders ---------- */

function editorActions(onSave, onClose) {
  const actions = el("div", "chr-dialog-actions");
  const save = el("button", "chr-btn chr-primary", "Save");
  save.addEventListener("click", onSave);
  const close = el("button", "chr-btn", "Close");
  close.addEventListener("click", onClose);
  actions.append(save, close);
  return actions;
}

function wrapField(label, input) {
  const f = el("label", "chr-field-block");
  f.appendChild(el("span", "chr-label", label));
  f.appendChild(input);
  return f;
}
