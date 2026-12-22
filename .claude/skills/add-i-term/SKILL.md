---
name: add-i-term
description: Add a new technical term with an "i" button to Network Map - glossary text from the spec, the term key, the Info button where the term appears, shown once by itself the first time. Use when a screen uses a word like "bridge" or "weak tie".
---

1. Glossary text: add `{ title, text }` to `t.glossary` in `src/ui/strings.ts`, using the wording from `docs/network-app-spec.md` (plain everyday words).
2. Add the key to `terms` in `src/data/guide.ts`. Seen terms are stored in localStorage `network-map-guide`, never in backups.
3. Place `<Info terms={['<key>']} />` right after the word, outside any `<label>` so it does not steal the label's tap. On the map use the `top` prop so the explanation does not cover the card. One button can hold several terms.
4. The explanation opens by itself once per term, one at a time; "Got it" or Escape closes it and focus goes back to the "i". Tap area stays 44 px (`.info`).
5. Test: in `tests/e2e/guide.e2e.ts` style (empty storageState = first-time user) check it opens once, closes, and does not open again after reload; check the 320 px layout.
