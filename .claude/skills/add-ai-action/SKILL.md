---
name: add-ai-action
description: Add a new Claude-powered button to Network Map - a function in src/ai going through client.ts, the privacy notice next to the button, contact details stripped, and tests that check what is sent. Use for any new AI feature.
---

1. Function in `src/ai/<action>.ts`, exported from `src/ai/index.ts`. Call Claude only through `askClaude` in `src/ai/client.ts` (streaming, json_schema output, errors as `AiError`). Never call `fetch` elsewhere.
2. Send only what the step needs. Run `removeContacts` on free text; never send names, notes, profiles or contact details unless the user ticked them. If names must be hidden and put back, use `[mark n]` like `changeTone.ts`.
3. UI: an explicit button (nothing is sent before it is pressed), and next to it a `notice` string in `strings.ts` saying exactly what is sent to Claude (Anthropic) and that everything else stays on the device. Work without a key too: offer the by-hand way.
4. AI answers are suggestions: store them with `confirmedByUser: false` until the user confirms, and let them untick wrong parts.
5. Tests: a unit test in `tests/ai/` for the request body; a Playwright test that routes `https://api.anthropic.com/**`, checks `sent` is empty before the press, and that the body has no names, contacts or notes. Ask the privacy-reviewer agent to check the change.
