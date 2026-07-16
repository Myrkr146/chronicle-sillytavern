/**
 * CHRONICLE — src/ui/briefingDialog.js
 * -----------------------------------------------------------
 * The "what does the AI actually see?" window. Shows the exact
 * briefing text, its token cost, and the injection settings
 * (on/off, depth, header line).
 */

import { el } from "./cards.js";
import { buildBriefing, estimateTokens, DEFAULT_HEADER } from "../briefing.js";
import { injectSettings, saveInjectSettings } from "../inject.js";

export function openBriefingDialog() {
  document.getElementById("chr-briefing")?.remove();

  const overlay = el("div", "chr-overlay");
  overlay.id = "chr-briefing";
  const box = el("div", "chr-dialog");
  const cfg = injectSettings();

  box.appendChild(el("h3", "chr-dialog-title", "Briefing — what the AI sees"));

  // --- live preview
  const text = buildBriefing();
  const preview = el("pre", "chr-preview",
    text || "(empty — no trackers with values are marked 👁 Send to AI)");
  box.appendChild(preview);
  box.appendChild(el("p", "chr-hint",
    text ? `≈ ${estimateTokens(text)} tokens. Injected as a system note, refreshed on every edit and every generation.`
         : "Fill in some tracker values and this comes alive."));

  // --- settings
  const enabled = el("label", "chr-toggle");
  const enabledInput = el("input");
  enabledInput.type = "checkbox";
  enabledInput.checked = cfg.enabled;
  enabled.append(enabledInput, el("span", "", "Inject briefing into the prompt"));
  box.appendChild(enabled);

  const depthField = el("label", "chr-field-block");
  depthField.appendChild(el("span", "chr-label",
    "Depth — how many messages from the bottom (0 = last, 1–4 typical)"));
  const depthInput = el("input", "chr-input");
  depthInput.type = "number"; depthInput.min = 0; depthInput.max = 100;
  depthInput.value = cfg.depth;
  depthField.appendChild(depthInput);
  box.appendChild(depthField);

  const headerField = el("label", "chr-field-block");
  headerField.appendChild(el("span", "chr-label", "Header line (instruction before the state)"));
  const headerInput = el("input", "chr-input");
  headerInput.type = "text";
  headerInput.value = cfg.header ?? DEFAULT_HEADER;
  headerField.appendChild(headerInput);
  box.appendChild(headerField);

  // --- actions
  const actions = el("div", "chr-dialog-actions");
  const save = el("button", "chr-btn chr-primary", "Save");
  const close = el("button", "chr-btn", "Close");
  actions.append(save, close);
  box.appendChild(actions);

  save.addEventListener("click", () => {
    saveInjectSettings({
      enabled: enabledInput.checked,
      depth: Math.max(0, parseInt(depthInput.value, 10) || 0),
      header: headerInput.value.trim() || DEFAULT_HEADER,
    });
    overlay.remove();
  });
  close.addEventListener("click", () => overlay.remove());
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });

  overlay.appendChild(box);
  document.body.appendChild(overlay);
}
