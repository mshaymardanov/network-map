# Decisions

Short log: what was decided and why.

| Date | Decision | Why |
|---|---|---|
| 2026-12-21 | Stack: Vite + TypeScript + Preact, Dexie, vite-plugin-pwa, d3-force; Vitest + Playwright | Small, well known, builds to static files for GitHub Pages, few dependencies |
| 2026-12-21 | Public repo `mshaymardanov/network-map`, GitHub Pages | Free Pages hosting; no user data is ever in Git |
| 2026-12-21 | No in-app mic; keyboard dictation hint instead | Chrome's speech API sends audio to Google; keyboard dictation works everywhere |
| 2026-12-21 | PDF text extracted on the device (pdf.js), only text sent to Claude | Less data leaves the device |
| 2026-12-21 | Free-text skill labels; ESCO later | Fast start; AI reuses existing labels to avoid duplicates |
| 2026-12-21 | Circles suggested by organisation, user can change them | Matches how people group colleagues; stays under user control |
| 2026-12-21 | "Moderately weak" = weak tie with contact in the last 12 months | Ranking needs it; no new field in the data model |
| 2026-12-21 | Second-degree contacts from shared projects + links added by hand | Only data the app can know with one user |
| 2026-12-21 | Check-back shown in the app on next open; no push | Calm interface; push on iOS needs extra set-up |
| 2026-12-21 | Backup is plain JSON, never includes the API key | Simple to restore; password option later |
| 2026-12-21 | Sonnet by default, setting to switch to Opus | Cost and speed on the user's own key |
| 2026-12-21 | English only, all text in `src/ui/strings.ts` | Finnish can be added later without touching components |
| 2026-12-21 | Kinds of help and career resources stored but not shown in v1 | Not part of the core loop |
| 2026-12-21 | Folder `Docs` renamed to `docs` | GitHub paths are case-sensitive |
| 2026-12-21 | PWA icon drawn by a stdlib Python script | No image tool dependency; redrawn after the design choice |
| 2026-12-21 | `*.json` git-ignored except config files | Exports and data dumps can never be committed by accident |
| 2026-12-21 | Spec and brief stay off GitHub (git-ignored, local only) | They hold private notes; the repo is public |
