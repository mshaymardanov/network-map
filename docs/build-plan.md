# Build plan: Network Map, version 1

Status: **approved, milestone 1 done, design accepted, milestone 2 done, milestone 3 done, milestone 5 done, milestone 7 done, milestone 7b done, milestone 8 done, v1.0 released, milestone 9 done, milestone 10 done, milestone 11 done, milestone 12 done, milestone 13 done, milestone 14 done, milestone 15 done (smooth on a real iPhone), milestone 16 done, milestone 17 done, milestone 18 done, milestone 19 done** · 24 Dec 2026

## Decisions from the interview

| # | Decision |
|---|---|
| Stack | Vite + TypeScript + Preact, Dexie (IndexedDB), vite-plugin-pwa, d3-force for the map. Vitest for logic, Playwright (iPhone/iPad viewports) for flows. No backend. |
| Hosting | Public GitHub repo `network-map`, GitHub Pages. No user data in Git, ever. |
| Devices | iPhone, iPad, MacBook Air. Tested pinned to the home screen on iPhone and iPad. Backup reminder mentions Safari's 7-day rule. |
| AI | Claude API, user's own key stored only in the browser. Default model Sonnet (`claude-sonnet-5-5`), setting to switch to Opus (`claude-opus-5-5`). All calls go through one module (`src/ai/client.ts`). Text sent only on an explicit button press, with a notice next to it. |
| Speech | No in-app mic. Large text box with hint "tap the mic on your keyboard to speak". In-app mic goes to future-ideas. |
| PDF | Text extracted on the device (pdf.js); only the text is sent to Claude. |
| Skills | Free-text labels; AI reuses existing labels. ESCO mapping later (`taxonomy reference` field stays empty for now). |
| Circles | AI suggests by organisation; user can rename and move people. |
| Ties | Strong / weak stored. "Moderately weak" = weak tie with contact in the last 12 months; dormant = no contact for 12+ months. No new field. |
| Second degree | From shared projects plus who-knows-whom links added by hand. |
| Check-back | Shown inside the app on next open, one week after an ask. No push notifications. |
| Backup | One plain JSON file. Never includes the API key. Password option later. |
| Language | English only. All interface text lives in `src/ui/strings.ts` so Finnish can be added later. |
| Home screen | The map fills the whole screen. Only small floating buttons on top: "Add a project", "Get help with a task", colour legend, menu. The menu holds Tasks, People and Settings (replaces the bottom tabs). |
| Light and dark | Follows the device by default, manual switch in Settings. White background in light mode. |
| Relationship type | New Person field `relationshipType`: work / family / friends / community / other. Sets the colour on the map; line thickness still shows tie strength. Type and colours can be changed by the user. |
| Design | Accepted 21 Dec 2026 (the preview page `design-options.html` was removed on 22 Dec 2026). Inter (bundled), gradient background, glowing people with initials, soft shadows, gentle movement. Notebook feel only in small details. |
| Contact details | Optional on each person: phone, email, LinkedIn or other links (`contacts` on Person, several allowed). Shown and editable on the profile, each one tappable. Stay on the device and in the backup file; never sent to the AI unless the user chooses to. |
| Left out of v1 | In-app mic, "something you could offer back", showing kinds of help / career resources (stored only), "go back to 2024?" prompts, LinkedIn import, nudges, introductions, offers, give-and-take. All listed in `future-ideas.md`; the data model keeps room for them. |
| Team | Six subagents in `.claude/agents/` (architect, data-layer, ai-layer, ui-layer, tester, privacy-reviewer). Work is split only when tasks are truly independent; the lead integrates and tests the core loop. Tester and privacy-reviewer check every milestone. |

## Folder layout

```
src/data/   data-layer   model types, Dexie database, export/backup/restore, sample data
src/ai/     ai-layer     client.ts (the one API module), prompts, extraction, matching, ask drafts
src/ui/     ui-layer     screens, map, i-buttons, guide cards, strings.ts
tests/      tester       unit + Playwright flows
```

Layers talk only through `src/data/index.ts` and `src/ai/index.ts`. The architect writes these interfaces first in each milestone.

## Milestones

Each milestone ends with: what works, how to try it on MacBook, iPhone and iPad, and what comes next. Then I wait for your OK.

### 1 · Skeleton and design choice
- CLAUDE.md, `.claude/settings.json`, the six agent files, `docs/decisions.md`, `docs/future-ideas.md`, `.gitignore` (exports, backups, `.env`, data dumps).
- Git repo, empty PWA (its three bottom tabs are replaced by the full-screen map and menu), deploy to GitHub Pages via GitHub Actions.
- **Design preview** from the user's own design direction, as one working preview (`design-options.html`, removed on 22 Dec 2026): full-screen draggable map, light and dark. **Accepted.**
- *Try it:* open the Pages URL on iPhone/iPad → Share → Add to Home Screen → opens full-screen, works offline.

### 2 · Data layer, backup and restore
- Full data model from the spec (all 11 entities, plus `relationshipType` and `contacts` on Person, `visibility` default private, `confirmedByUser` default no).
- Export everything to one file, restore from it (with a "this replaces your data" confirmation), backup reminder.
- Made-up sample data (about 60 people, so the cluster view can be tested).
- Settings screen: API key (stored only on the device), model switch, light/dark switch, relationship colours.
- *Try it:* load sample data, export, clear, restore, check that everything is back.

### 3 · Add a project
- Paste first, then PDF upload. The AI pulls out project, dates, people, roles and skills. Confirm screen where you tick or fix each item.
- Phone numbers, email addresses and links found in the text are taken out before it is sent, unless the user ticks "send contact details too". The user sees this next to the button.
- Notice next to "Read this project": what is sent and where.
- Works without a key: manual entry, plus a note on how to add a key.
- *Try it:* paste a made-up project summary, confirm, see people appear in the People tab.

### 4 · Map, profile, add a person
- Map home, full screen: drag, zoom, tap a person to highlight their links and fade the rest; node size by how connected someone is, colour by relationship type, legend. You in the centre, thick solid / thin dashed lines, grey who-knows-whom lines, circles, clusters above ~50 people, bridge person highlighted.
- Preview card → full profile (skills 1–4 with example, projects together, dormant flag, visibility).
- Contact details on the profile: add, edit, remove. Tapping one opens the phone, email or link (only `tel:`, `mailto:` and `http(s):` addresses are ever opened).
- Add a person: "What do people come to them for?" → suggested skills to confirm.
- *Try it:* with sample data, tap a circle, a person, the bridge.

### 5 · Get help with a task
- Task in plain words → skills needed → people per skill, ranked by task type (information/opportunities → moderately weak ties; support → strong ties).
- No match: dormant ties → second-degree → guided "Do you know anyone who…?" → Add a person pre-filled.
- AI receives only the task plus the names of skills. Who has them is worked out on the device, so no names or person ids are sent. Never contact details.
- *Try it:* "Design and build a mobile app" with sample data.

### 6 · Focused ask
- One ask per person: their part, time estimate, tie chips, "why you thought of them", editable draft ending with the referral ask, tone buttons, "People say yes more often than we expect."
- Start small: asking can feel scary, so the first asks the app suggests are small ones, like asking for advice rather than a big favour. Bigger asks come later, once the user has a few good experiences (asks marked "helped" in the check-back).
- Copy, log the ask, in-app check-back after a week (helped? thanked? update skill level?).
- *Try it:* draft, change tone, copy into Notes; set the device date forward to see the check-back.

### 7 · Plain language and guide
- i-buttons with the spec glossary (44 px tap area), each shown once in context the first time.
- Four guide cards with the spec text; "Skip the guide" for returning users, turned back on in Settings.

### 7b · Projects together (asked for on 22 Dec 2026)
- On each person's profile, "See all projects together": every project done with that person, newest first.
- For each project: the dates, the person's role and the skills they used in it.
- Tapping a project opens it. There is no project page yet, so this adds a simple read-only one: name, dates, description and who took part.
- Built from the existing ProjectMember data (role, skillIds); no new fields.
- *Try it:* open a sample person who was in several projects, see the list, tap one.

### 8 · Full test and release
- Core loop end to end on iPhone, iPad and MacBook (pinned and in the browser).
- Check that no AI request contains contact details unless the user chose it.
- Final privacy review: network calls go only to the Claude API, no key in any export, no user data in Git, no tracking.
- Deploy, tag `v1.0`.

## After version 1.0 (asked for on 22 Dec 2026)

### 9 · Several circles open at once
- Any number of circles can be open at the same time, not just one.
- An "Open all / Close all" button shows everyone and who is in which circle.
- *Try it:* open two sample circles, then Open all and Close all.

### 10 · Profile photos
- Add a photo on a person's profile, from the camera or photo library.
- Resized and compressed on the device (about 256 px) so storage and backups stay small.
- Stored on the device only, included in export and backup, never sent to Claude.
- Shown inside the person's ball on the map; initials when there is no photo.
- *Try it:* add a photo, see it on the map, make a backup and restore it.

### 11 · Drag people between circles
- Dragging a person only moves them on the screen, unless they are let go inside another circle's cloud.
- Letting go there moves them to that circle and shows "Moved [name] to [circle] · Undo".
- Changing the circle from the profile stays as it is.
- *Try it:* drag a sample person into another circle, then Undo.

### 12 · Constellation look for the map (chosen 22 Dec 2026)
- The map screen gets the night look from `design-notes.md`: deep navy background with fine dots, people as glowing points in their relationship colours, bigger and brighter with more connections.
- You in the middle in warm gold; bridges get a gold ring. Thin curved lines between people.
- Small, faint corner panels with real numbers only (people, circles, bridges).
- Buttons, cards and the note on the map fit the night look. Other screens stay as they are for now.
- *Try it:* load the sample people, open all circles, drag someone, open a card; check on iPhone and iPad.

### 13 · Closeness by distance, several types and circles (asked for on 22 Dec 2026, on main)
- No lines from you by default: closer ties sit nearer to you, weaker further out, dormant ties at the outer edge and dimmer. Circles stay as clouds around you; inside a cloud, closer ties sit on the side nearest you. Tap yourself to see your lines for a moment.
- A person can have several relationship types (a ring split into those colours) and several circles: one home circle where they sit, the others as small coloured dots. Tapping a circle lights up all its members. The person form edits types and circles as tags and picks the home circle. Belonging to two circles makes someone a bridge.
- Quieter lines between people, gold bridge lines stand out. Names show on hover or tap, and always for bridges and close ties. People with the same initials get a small number. The card of a bridge says in plain words which circles they link.
- *Try it:* load the sample people; tap yourself; tap a circle; give someone a second circle and type.

### 14 · Richer tie strength, reach and current needs (tried on a branch, kept 22 Dec 2026)
- Four 1 to 5 ratings per person (time, emotional closeness, trust and confiding, mutual help), each with an "i"; an overall closeness score sets the distance on the map, and strong / weak / dormant is worked out from it. Existing strong / weak become starting values. Claude may suggest starting values when reading a project; you confirm them.
- Their reach (where they have connections, position and influence, who they can introduce you to) and what they are working on (with its date; "may be out of date" after about 6 months), in a closed "More about them" section. Never sent to Claude unless a button clearly says so.
- "Get help with a task" suggests people whose reach covers a missing skill's field. High reach makes the ball a little bigger. The ask screen shows their current need as a reminder, never in the message.
- *Try it:* open a filled-in sample profile; switch between the branch and main.

### 15 · Performance pass (asked for on 22 Dec 2026, no hurry)
- Keep the current look, but make it light. The layout simulation stops once the map has settled; animation runs only while you drag, zoom or tap.
- The glow is drawn cheaply, without heavy blur filters on every person.
- All animation pauses when the tab is hidden.
- Respects "reduce motion", and a "Simple map" setting turns off glow and pulses.
- *Try it:* on a real iPhone with 300 people: does it stay smooth? Report what was measured.

### 16 · Show who a selected person is connected to (asked for on 22 Dec 2026)
- When you tap a person, their lines to everyone they know light up clearly, and those people are highlighted too (also in other circles). Everyone else fades back.
- Line style shows the kind of tie: close ties stronger, weaker ties thinner, dormant ones dashed or dimmer, and the gold bridge line kept.
- A short line on the person card says how many people they are connected to; tapping the empty map clears it.
- *Try it:* tap Lena Berg on the sample map and see her links across circles.

### 17 · Weekly reconnect nudge (chosen from future ideas, 23 Dec 2026)
- At most once a week the map shows one small card: someone you have not been in touch with for longer than usual, with a concrete reason from what you wrote (what they are working on, their reach, who they could introduce you to).
- "I got in touch" sets today as last contact; "Not this week" hides it until next week; "Later" hides it until the app is opened again; you can open their card from it.
- Nobody is suggested twice within 90 days. Worked out on the device; no AI, nothing leaves the phone. Nudges are in the backup.
- *Try it:* load the sample people and open the map.

### 18 · Introduction suggestions (chosen from future ideas, 23 Dec 2026)
- Two people you are in touch with who do not know each other yet: one is working on something the other knows about (their skills, reach or who they can introduce), or both know people in the same field.
- Shares the weekly card with the reconnect nudge, taking turns, so still at most one card a week. "What they are working on" only counts if written in the last six months.
- "I introduced them" marks them as knowing each other on the map; "Not this week" and "Later" as before. No pair twice within 90 days.
- Worked out on the device; no AI, nothing leaves the phone.
- *Try it:* load the sample people; a week after first use, Lena Berg and Sana Pohl are suggested.

### 19 · Password-protected backup (chosen from future ideas, 24 Dec 2026)
- In Settings, an optional password (at least 8 characters, typed twice) locks the backup file. Without the password nobody can read it; the app cannot open it either, so a forgotten password cannot be recovered.
- Restoring a locked file asks for its password; a wrong password changes nothing. Files without a password work as before.
- Locked with AES-GCM in the browser; the key comes from the password (PBKDF2, 600,000 rounds). The password is never saved. Nothing leaves the device.
- *Try it:* Settings → type a password twice → Save a backup → Delete all → Restore a backup → type the password.

## Project skills to write as we go
- `add-screen`: new screen + route + strings + test.
- `add-i-term`: glossary entry + i-button + first-time display.
- `add-ai-action`: new AI button with its notice, going through `client.ts`.
