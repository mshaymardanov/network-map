---
name: add-screen
description: Add a new screen to Network Map - route in App.tsx, title and text in strings.ts, back target, and a Playwright test at Mac, iPhone and iPad sizes. Use when a milestone needs a new page.
---

1. Text first: add the title to `t.screens` in `src/ui/strings.ts` (this also adds the screen to the `Screen` type) and every other visible word in its own group there. No literal text in components.
2. Component in `src/ui/<Name>.tsx`. Read data only through `src/data/index.ts` (or `src/ai/index.ts`); add a function there if needed, with a unit test in `tests/data/`.
   - Load in `useEffect`; show `t.loadFailed` on error and a plain "no longer in the app" line when the record is gone.
   - Reuse existing classes: `leaf`, `entry`, `soft`, `pill`, `quiet`, `ul.leaf.people` for tappable rows.
3. Wire it in `src/ui/App.tsx`: state for any id, a line `{screen === '<name>' && <Name … />}`, and its back target in the `back` chain. If the screen renders its own `<h1>`, add it to the list that skips the generic heading.
4. Test in `tests/e2e/<name>.e2e.ts` with `test.use({ serviceWorkers: 'block' })`: open it, check the content, go back, check `scrollWidth <= innerWidth`, take a full-page screenshot and look at the iPhone one.
5. Run `npx tsc --noEmit -p .`, `npm test`, then `npm run test:e2e` once: the full suite, then the speed checks alone (never two Playwright runs at a time). Fix older tests the change breaks.
