/**
 * CHRONICLE — src/bus.js
 * -----------------------------------------------------------
 * A ten-line event bus so modules can react to state changes
 * without importing each other in circles.
 */
const listeners = {};

export function on(event, fn) {
  (listeners[event] ??= []).push(fn);
}

export function emit(event, payload) {
  for (const fn of listeners[event] ?? []) {
    try { fn(payload); } catch (e) { console.error("[Chronicle bus]", e); }
  }
}
