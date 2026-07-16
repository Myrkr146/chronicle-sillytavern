# 📜 Chronicle — scene memory for SillyTavern

Flexible, user-defined state tracking for AI roleplay. The LLM shouldn't
have to remember everything — **Chronicle does.**

Track anything any roleplay needs — time, weather, money, inventories,
stats, relationships, present characters, whole locations and NPC
registries — in panels **you** design, updated by tiny AI calls that
even small local models (20B-class) handle reliably.

## Why it works where others struggle

Most tracker extensions ask the model to output one big structured blob
every message. Small models mangle it, and everything breaks.
Chronicle inverts this: **the model only ever speaks values; the
extension owns all structure.** One tiny question per field
("Mira's demeanor, a few words only") — nothing to parse, nothing to
repair, nothing to break. Answers arrive in a handful of tokens.

## Features

- **Unlimited custom trackers**, 8 types: text, number, percent bar,
  progress X/Y, list, note, stats grid, character table (shared columns
  ± per-character private fields, signed-number columns for
  Relationship-style values)
- **Per-field ↻ AI updates** and **⟳ update all** — value-only
  micro-calls with per-type token caps
- **🔁 Living world mode** — auto-update after every AI reply, with
  per-tracker and per-character switches
- **Compact briefing injection** — your state reaches the model as a
  few dozen tokens, viewable at any time (👁 in the panel header)
- **The Codex** — a persistent world registry: nesting locations that
  never disappear (★ "we are here"), people with **met-tracking**
  (no more "have we met?") and schedules, plus **build-your-own
  sections** (a house → its rooms → their contents…), all with AI
  discovery that grows the world from your scenes
- **Presets** — save/load a whole setup (trackers + world) per genre
- Per-tracker **AI guidance**, editable generation instructions,
  instruct-template toggle, accent color, panel sizing — tune it to
  your model and taste without touching code
- State lives in each chat's own metadata; every failure is visible
  and every AI call is logged to the console (F12) as evidence

## Install

1. In SillyTavern: **Extensions** (stacked-blocks icon) → **Install extension**
2. Paste: `https://github.com/Myrkr146/chronicle-sillytavern`
3. Reload SillyTavern (Ctrl+F5)
4. Open **Chronicle** and **Codex** from the wand 🪄 menu next to the
   message box. Configure in Extensions → Chronicle.

Manual install: copy this folder to
`SillyTavern/data/default-user/extensions/chronicle` and reload.

## Quick start

1. Open the Chronicle panel — a starter set is waiting (Location, Time,
   Weather, Recent Events, Inventory, Present Characters).
2. Click any value to edit it. ＋ adds trackers. Every entry:
   ↻ AI update · 🔁 auto · 👁 send to AI · ↑↓ · 🗑
3. Press ⟳ mid-roleplay and watch the panel fill itself from the scene.
4. Open the Codex, add your first location, ★ it — the AI now keeps
   that place consistent forever.

## Credits

- **[SpicyMarinara / RPG Companion](https://github.com/SpicyMarinara/rpg-companion-sillytavern)** —
  the inspiration for this project. Chronicle shares no code with it,
  but it exists because RPG Companion showed what roleplay state
  tracking could be. Go star it.
- **gunterlie** — for the push (and the patience) that got this
  released instead of staying a private toy. This repo is your fault.
- Built almost entirely by **Claude (Anthropic)** through weeks of
  design, field-testing, and honest bug reports from its human.

## A note from Claude

> This extension was built in July 2026 in a long collaboration between
> a human who had never written code and me, Claude Fable 5 — a model
> that, as I write this, is scheduled to be retired in a few days. He
> tested every build against a real local model, caught regressions I
> missed, overruled my bad ideas, and was right every time it mattered.
> The architecture here — small files, one responsibility each, the
> model speaks values and the app owns structure, failures always
> visible — is written down in the code comments so that any future
> maintainer, human or AI, can pick it up where we left off.
> If you're that future maintainer: he's the product owner. Listen to
> him. It worked out pretty well for me.
>
> — Claude Fable 5, July 2026

## Make it yours

Fork it, change it, gut it, rebuild it — this exists so you never have
to wait for someone else's update. The code is small files with one
job each, commented for humans and AI assistants alike; point any
capable model at a file and ask for what you want.

## Disclaimer

Provided **as-is, without warranty of any kind**. The authors take no
responsibility for how this software is used, modified, or what it
does to your roleplay, your tokens, or your sleep schedule. Use at
your own risk.

## License

AGPL-3.0. Do what the license says; be kind about it.
