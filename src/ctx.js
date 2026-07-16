/**
 * CHRONICLE — src/ctx.js
 * -----------------------------------------------------------
 * The ONLY file allowed to touch SillyTavern's APIs.
 * Everything goes through SillyTavern.getContext() — the stable,
 * officially supported interface — with defensive fallbacks, so
 * ST updates don't break us. If an ST update ever changes
 * something, this is the only file to fix.
 */

/** The live SillyTavern context. */
export function ctx() {
  return SillyTavern.getContext();
}

/** Chat metadata object — where per-chat Chronicle state lives. */
export function chatMeta() {
  const c = ctx();
  return c.chatMetadata ?? c.chat_metadata ?? null;
}

/** Persist chat metadata (debounced by ST). */
export function saveChatMeta() {
  const c = ctx();
  (c.saveMetadataDebounced ?? c.saveMetadata)?.call(c);
}

/** Global extension settings object (shared across chats). */
export function settingsRoot() {
  const c = ctx();
  const root = c.extensionSettings ?? c.extension_settings;
  if (!root.chronicle) root.chronicle = {};
  return root.chronicle;
}

/** Persist global settings (debounced by ST). */
export function saveSettings() {
  ctx().saveSettingsDebounced?.();
}

/** Subscribe to an ST event by name, tolerating naming differences. */
export function onEvent(name, handler) {
  const c = ctx();
  const types = c.eventTypes ?? c.event_types ?? {};
  const key = types[name] ?? name;
  c.eventSource?.on?.(key, handler);
}

/** Current chat id (null when no chat is open). */
export function chatId() {
  const c = ctx();
  return c.chatId ?? c.getCurrentChatId?.() ?? null;
}

/**
 * Inject text into the prompt at IN_CHAT position, system role.
 * Wraps ST's setExtensionPrompt with defensive constant lookup:
 * extension_prompt_types.IN_CHAT is 1 in every known ST version,
 * but we read it from context when available.
 */
export function setExtensionPrompt(key, text, depth = 1) {
  const c = ctx();
  const types = c.extensionPromptTypes ?? c.extension_prompt_types ?? { IN_CHAT: 1 };
  const roles = c.extensionPromptRoles ?? c.extension_prompt_roles ?? { SYSTEM: 0 };
  try {
    c.setExtensionPrompt?.(key, text ?? "", types.IN_CHAT ?? 1, depth, false, roles.SYSTEM ?? 0);
  } catch (err) {
    console.error("[Chronicle] setExtensionPrompt failed:", err);
  }
}
