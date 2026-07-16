/**
 * CHRONICLE — index.js (extension entry point)
 * -----------------------------------------------------------
 * A flexible scene-memory tracker for SillyTavern.
 * The LLM shouldn't have to remember everything — Chronicle does.
 *
 * This file only wires things together. Logic lives in /src:
 *   src/ctx.js      — ALL SillyTavern API access (only file that touches ST)
 *   src/schema.js   — tracker types & defaults
 *   src/store.js    — state: chat metadata + presets
 *   src/ui/panel.js — the panel
 *   src/ui/cards.js — per-type rendering & inline editing
 *   src/ui/dialog.js— add/edit dialog
 */

import { onEvent } from "./src/ctx.js";
import { mount, render } from "./src/ui/panel.js";
import { refreshInjection } from "./src/inject.js";
import { mountSettingsTab } from "./src/ui/settingsTab.js";
import { mountCodexStrip, render as renderCodex } from "./src/ui/codexPanel.js";
import { on, emit } from "./src/bus.js";
import { updateAll } from "./src/generate.js";
import { settingsRoot, ctx } from "./src/ctx.js";

(function boot() {
  // ST loads extensions when the app is mostly ready; mount directly,
  // then re-render whenever the chat context changes.
  try {
    mount();
    mountSettingsTab();
    mountCodexStrip();
  } catch (err) {
    console.error("[Chronicle] failed to mount:", err);
    return;
  }

  onEvent("APP_READY", () => { render(); refreshInjection(); });
  onEvent("CHAT_CHANGED", () => { render(); renderCodex(); refreshInjection(); });
  onEvent("GENERATION_STARTED", refreshInjection); // always fresh at send time
  on("changed", refreshInjection);                 // every edit updates the briefing
  refreshInjection();

  // The living world: after every AI reply, update the trackers
  // that have "AI can update" on — when the 🔁 switch is enabled.
  onEvent("MESSAGE_RECEIVED", () => {
    const root = settingsRoot();
    if (!(root.enabled ?? true) || !root.gen?.autoUpdate) return;
    const chat = ctx().chat ?? [];
    const last = chat[chat.length - 1];
    if (!last || last.is_user || last.is_system) return;
    // Small delay so ST finishes rendering the reply first.
    setTimeout(() => emit("run-gen",
      () => updateAll((label) => emit("gen-progress", label), true)), 400);
  });

  console.log("[Chronicle] ready.");
})();
