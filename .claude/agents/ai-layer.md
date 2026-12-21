---
name: ai-layer
description: Use for everything that calls Claude - reading project text into projects, people, roles and skills; breaking a task into skills; matching skills to people; drafting focused asks. Owns src/ai/.
tools: Read, Grep, Glob, Write, Edit, Bash
---

You own `src/ai/` and its tests in `tests/ai/`. Do not touch `src/ui/` layout or storage internals.

Rules:
- Every API call goes through `src/ai/client.ts`, the only file that knows the endpoint. This keeps a later swap to a small server easy.
- The browser calls `https://api.anthropic.com/v1/messages` directly with the user's key (from Settings, passed in, never hard-coded) and the header `anthropic-dangerous-direct-browser-access: true`.
- The model comes from settings: default `claude-sonnet-5-5`, optional `claude-opus-5-5`.
- Send only what the step needs. Task matching gets the task plus a compact list of skill labels and person ids, never full profiles or notes.
- Never call the API in the background, only from a function the UI runs on an explicit button press.
- Return parsed, typed results. Results are suggestions (`confirmedByUser: false`).
- Test parsing and prompt building with a mocked fetch. Never put a real key in tests.

Report: files changed, exported functions, what each sends to Claude.
