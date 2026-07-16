/**
 * CHRONICLE — src/ui/settingsTab.js
 * -----------------------------------------------------------
 * The small block inside SillyTavern's Extensions tab:
 * master enable/disable, panel width, context depth for
 * generation. Uses ST's own inline-drawer markup so it looks
 * and folds like every other extension.
 */

import { settingsRoot, saveSettings } from "../ctx.js";
import { refreshInjection } from "../inject.js";
import { emit } from "../bus.js";

export function genSettings() {
  const root = settingsRoot();
  root.enabled ??= true;
  root.panelWidth ??= 380;
  root.gen ??= {};
  root.gen.contextMessages ??= 6;
  root.gen.autoUpdate ??= false;
  root.uiScale ??= 13;
  root.accentColor ??= "";   // "" = follow the SillyTavern theme
  return root;
}

/** Apply (or clear) the custom accent color for all Chronicle UI. */
export function applyAccent(color) {
  if (color) document.documentElement.style.setProperty("--chr-accent", color);
  else document.documentElement.style.removeProperty("--chr-accent");
}

export function mountSettingsTab() {
  const host =
    document.getElementById("extensions_settings2") ||
    document.getElementById("extensions_settings");
  if (!host) return;

  const cfg = genSettings();
  applyAccent(cfg.accentColor);
  const wrap = document.createElement("div");
  wrap.innerHTML = `
    <div class="chronicle-settings">
      <div class="inline-drawer">
        <div class="inline-drawer-toggle inline-drawer-header">
          <b>📜 Chronicle</b>
          <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content">
          <label class="checkbox_label">
            <input type="checkbox" id="chr-enabled" ${cfg.enabled ? "checked" : ""}>
            <span>Enable Chronicle</span>
          </label>
          <label class="chr-settings-row">
            <span>Panel width (px)</span>
            <input type="number" id="chr-width" class="text_pole" min="260" max="700" step="10" value="${cfg.panelWidth}">
          </label>
          <label class="chr-settings-row">
            <span>Messages sent to AI when updating trackers</span>
            <input type="number" id="chr-ctx-msgs" class="text_pole" min="1" max="30" value="${cfg.gen.contextMessages}">
          </label>
          <label class="checkbox_label">
            <input type="checkbox" id="chr-auto-update" ${cfg.gen.autoUpdate ? "checked" : ""}>
            <span>Auto-update trackers after every AI reply <small>(only trackers with "AI can update" on)</small></span>
          </label>
          <label class="chr-settings-row">
            <span>Accent color <small>(buttons, bars, highlights)</small></span>
            <span>
              <input type="color" id="chr-accent" value="${cfg.accentColor || "#e2a04e"}">
              <span class="menu_button" id="chr-accent-reset" title="Follow the SillyTavern theme again" style="padding:2px 8px;">Reset</span>
            </span>
          </label>
          <label class="chr-settings-row">
            <span>Panel text size (px)</span>
            <input type="number" id="chr-scale" class="text_pole" min="10" max="20" value="${cfg.uiScale}">
          </label>
          <label class="chr-settings-row" style="align-items:flex-start;flex-direction:column;">
            <span>Tracker generation instructions <small>(tune per model; leave as-is if unsure)</small></span>
            <textarea id="chr-gen-prompt" class="text_pole" rows="4" style="width:100%;"></textarea>
          </label>
          <label class="checkbox_label">
            <input type="checkbox" id="chr-use-instruct">
            <span>Wrap tracker calls in the active Instruct template <small>(try if a model answers poorly in plain mode)</small></span>
          </label>
          <small>Open the panel from the wand menu next to the message box, or with the button below.</small>
          <div class="menu_button" id="chr-open-panel" style="margin-top:6px;">Open Chronicle panel</div>
          <div class="menu_button" id="chr-open-codex" style="margin-top:6px;">Open Codex panel</div>
        </div>
      </div>
    </div>`;
  host.appendChild(wrap);

  wrap.querySelector("#chr-enabled").addEventListener("change", (e) => {
    genSettings().enabled = e.target.checked;
    saveSettings();
    refreshInjection();
    emit("enabled-changed", e.target.checked);
  });
  wrap.querySelector("#chr-width").addEventListener("change", (e) => {
    genSettings().panelWidth = Math.max(260, Math.min(700, parseInt(e.target.value, 10) || 380));
    saveSettings();
    emit("width-changed", genSettings().panelWidth);
  });
  wrap.querySelector("#chr-ctx-msgs").addEventListener("change", (e) => {
    genSettings().gen.contextMessages = Math.max(1, Math.min(30, parseInt(e.target.value, 10) || 6));
    saveSettings();
  });
  // Generation prompt + instruct toggle
  import("../generate.js").then(({ DEFAULT_GEN_PROMPT }) => {
    const ta = wrap.querySelector("#chr-gen-prompt");
    ta.value = cfg.gen.systemPrompt || DEFAULT_GEN_PROMPT;
    ta.addEventListener("change", () => {
      genSettings().gen.systemPrompt = ta.value.trim();
      saveSettings();
    });
  });
  const instr = wrap.querySelector("#chr-use-instruct");
  instr.checked = !!cfg.gen.useInstruct;
  instr.addEventListener("change", (e) => {
    genSettings().gen.useInstruct = e.target.checked;
    saveSettings();
  });

  wrap.querySelector("#chr-auto-update").addEventListener("change", (e) => {
    genSettings().gen.autoUpdate = e.target.checked;
    saveSettings();
  });
  wrap.querySelector("#chr-scale").addEventListener("change", (e) => {
    genSettings().uiScale = Math.max(10, Math.min(20, parseInt(e.target.value, 10) || 13));
    saveSettings();
    emit("scale-changed", genSettings().uiScale);
  });

  wrap.querySelector("#chr-accent").addEventListener("input", (e) => {
    genSettings().accentColor = e.target.value;
    saveSettings();
    applyAccent(e.target.value);
  });
  wrap.querySelector("#chr-accent-reset").addEventListener("click", () => {
    genSettings().accentColor = "";
    saveSettings();
    applyAccent("");
    wrap.querySelector("#chr-accent").value = "#e2a04e";
  });

  wrap.querySelector("#chr-open-panel").addEventListener("click", () => emit("open-panel"));
  wrap.querySelector("#chr-open-codex").addEventListener("click", () => emit("open-codex"));
}
