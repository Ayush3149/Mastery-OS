# Mastery-OS — Master Architecture Specification

## 1. Core Philosophy
Mastery-OS is a zero-build, offline-first dark-mode Progressive Web App (PWA) built around the **5-Pillar Universal Mastery System** (Pre-Work + Pillars 1–5). Progress is measured by cleared mastery gates and retired diagnostic errors, not study hours.

## 2. Tech Constraints
- **Stack:** Vanilla HTML5, CSS3, ES Modules JavaScript (zero Node/React/Vite build tools so it is editable directly on mobile via GitHub).
- **Paths:** Strictly relative `./` paths for GitHub Pages subdirectory compatibility (`/Mastery-OS/`).
- **Storage:** Local `IndexedDB` (`MasteryOS_DB`) with `navigator.storage.persist()` + 1-tap JSON Export/Import.
- **Privacy:** No personal data or API keys in GitHub. Gemini API keys (Pass 5) stay strictly in local device `localStorage` (BYOK).
- **UI Palette:** Dark mode primary (`#0B0D10` bg, `#12151C` surface, `#1A1F2B` elevated, `#6366F1` accent, `#10B981` cleared, `#F59E0B` gated/warn, `#EF4444` error). Mobile-first tap targets >= 44px.

## 3. Subject Modes
Every subject runs one of three modes that dynamically swap micro-tasks across the same 5 pillars:
- `conceptual` (Physics, Math, CS): Derivations, faded worked examples, archetypes, invariant triggers, productive failure.
- `memory` (Inorganic Chem, Bio, Russian): Causal skeletons, exception tables, reversed scenarios, cross-system matrices.
- `expression` (English, Rhetoric, Debates): Text deconstruction, strict word-limit drills, dual-side debates, vocab injection, unscripted speeches.

## 4. Core Rules
- **Anti-Overconfidence Gate Lock:** Pillar 5 remains locked until Pillars 1, 2, and 3 are 100% checked off.
- **Chapter Compression Trigger:** When all topics in a chapter clear Pillars 1–3, prompt Layer 2 Chapter Trigger Sheet + Chapter Fusion.
- **Diagnostic Error Log (Pass 2):** Tags are `P1/P2/P3` (STEM/Memory) or `Format/Evidence/Filler` (Expression). Retirement requires `2/2` clean solves on separate spaced days.
- **Retention Engine (Pass 3):** FSRS scheduling + Blind Interleaved Test Builder (hides chapter headers during a 15-second Principle-First Pause).

## 5. Build Roadmap
- **Pass 1 (Live):** `SPEC.md`, `index.html`, `styles.css`, `db.js`, `app.js` (Syllabus Tree, Modes, Pillar Gates, Chapter Trigger, IndexedDB, JSON Backup).
- **Pass 2:** Pillar Session Runner (Struggle Floor Timer, English Word-Limit Guardrail + Vocab Injector), Dual-Layer Note Vault, Diagnostic Error Log (`0/2 -> 2/2`).
- **Pass 3:** Offline `fsrs.js` scheduler + Blind Interleaved Test Builder.
- **Pass 4:** `manifest.json`, icons, and `sw.js` (Chrome Android standalone Install App + full offline caching).
- **Pass 5:** `ai.js` (BYOK Gemini Critic for English debates & STEM photo audits + Pillar Question Engine).
