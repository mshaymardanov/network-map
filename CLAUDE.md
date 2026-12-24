# Network Map — instructions for Claude Code

This file holds instructions for Claude Code only. **Never put user data here or anywhere in Git.**

## What this app is

A progressive web app that helps one person map the people around them, see what concrete skills each one has, and find the right person for a task. It is a modern version of **grandma's notebook**: warm, private and personal, not a corporate dashboard. People are added through projects ("projects, not contacts"): the user describes a project, AI pulls out the people, roles and skills, and the map builds itself. Full spec: `docs/network-app-spec.md`. Plan: `docs/build-plan.md`. Decisions: `docs/decisions.md`.

At the start of every session, read `docs/build-plan.md` first, including its checklist, and tick it after every step.

## Version 1 core loop

Add a project (speak via keyboard dictation, paste or upload a PDF) → the map builds itself → describe a task → see who can help → send a focused ask.

Every feature must serve this loop. Anything else goes to `docs/future-ideas.md`, and the user is told.

## Tech

- Vite + TypeScript + Preact, Dexie (IndexedDB), vite-plugin-pwa, d3-force for the map. Vitest + Playwright for tests. No backend.
- Data stays on the device. Export / backup / restore as one JSON file. The backup reminder mentions Safari's 7-day rule (iPhone/iPad clear site data after 7 days without use unless the app is pinned to the home screen).
- AI: Claude API with the user's own key, stored only in the browser (never in code, Git, exports or backups). Default model `claude-sonnet-5-5`, setting for `claude-opus-5-5`. All calls go through `src/ai/client.ts`.
- Hosting: GitHub Pages, repo `mshaymardanov/network-map`, base path `/network-map/`.
- Target devices: iPhone and iPad (pinned to the home screen) and MacBook Air in Chrome.

## Plain language

- Everyday words in the interface: "people", not "nodes" or "actors".
- Every remaining technical term (strong tie, weak tie, dormant tie, second-degree contact, bridge, referral ask…) gets an "i" button with the glossary text from the spec. Tap area at least 44 px. Show each explanation once in context the first time.
- All interface text lives in `src/ui/strings.ts` (English now, Finnish later). No literal text in components.

## Privacy rules

- All data stays on the device. The only network request the app makes is to `api.anthropic.com`, and only when the user presses an explicit AI button.
- Each AI button has a short notice next to it: this text is sent to Claude (Anthropic) to be read; everything else stays on the device.
- Send only the text a step needs (task matching: task + skill labels + person ids, never full profiles or notes).
- Contact details (phone, email, links) are never sent to the AI unless the user chooses to.
- Every Person and Project has `visibility`, default `private`. AI suggestions are stored with `confirmedByUser: false` until confirmed.
- No analytics, trackers, CDNs or external fonts.
- Sample and test data are made up. No real names, contacts, project texts, exports or keys in Git.

## Commands

- `npm run dev`: local server, also reachable from the phone on the same Wi-Fi (the URL is shown in the output, path `/network-map/`).
- `npm test`: unit tests.
- `npm run test:e2e`: Playwright flows on Mac, iPhone and iPad sizes (first time: `npx playwright install webkit`).
- `npm run build`: type-check and build to `dist/`.
- Deploy: push to `main`; GitHub Actions builds and publishes to https://mshaymardanov.github.io/network-map/
- Icons: `python3 scripts/make-icons.py public`.

## Team

The main session is the lead: it hands out tasks, integrates the results and tests the core loop itself. Subagents in `.claude/agents/`: architect (docs/plans/interfaces), data-layer (`src/data/`), ai-layer (`src/ai/`), ui-layer (`src/ui/`, `public/`), tester (`tests/`), privacy-reviewer (read-only). Work is split only when tasks are truly independent. Each task states its inputs, expected output and the files it may change. Tester and privacy-reviewer check every milestone before it is reported as done. Layers talk only through `src/data/index.ts` and `src/ai/index.ts`. Propose a new subagent to the user before creating one.

Repeated procedures become project skills in `.claude/skills/`.
