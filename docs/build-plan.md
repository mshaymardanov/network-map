# Build plan: Network Map, version 1

Status: **approved, milestone 1 done, design accepted, milestone 2 done, milestone 3 done, milestone 5 done, milestone 7 done, milestone 7b done, milestone 8 done, v1.0 released, milestone 9 done, milestone 10 done, milestone 11 done, milestone 12 done, milestone 13 done, milestone 14 done, milestone 15 done (smooth on a real iPhone), milestone 16 done, milestone 17 done, milestone 18 done, milestone 19 done, stage 1.1 and 1.2 done; new design Parts A and B done on `design-polish` (not merged yet); now the rest of stage 1** · 25 Dec 2026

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

## Next: stage 1, the new design, then stages 2 and 3 (from 24 Dec 2026)

From the owner's next-steps file and the approved design spec (both kept out of Git, in the project folder). Order of work as the owner gave it. Read this list first in every new session and tick it after every step.
Marks: [x] done · [~] in progress · [?] built, waiting for the owner's OK · [ ] not started · [-] skipped.

### Done before stage 1
- [x] Stage 0: live site and local version compared; milestone 19 published (commit c2e7bfe).
- [x] Next-steps file, design spec and the two design pictures added to .gitignore.

### Step 1 · Stage 1.1 and 1.2 (branch `stage-1`, merge after the owner's OK)
- [x] 1.1 Skill matching finds close wording without AI.
  - [x] Reproduced: "Grant writing", "Grant applications", "writing grants" found 0 of the 5 people with "Writing grant applications".
  - [x] Close wording by shared words, ignoring general words (writing, planning, running, making, managing…); "Writing songs" and "Carpentry" do not match.
  - [x] "Close match" section with "Yes, this counts" / "No, not this".
  - [x] Answers stored by skill name in their own table (`skillPairs`), outliving tasks; in the backup; old backups still restore.
  - [x] Pick any existing skill by hand ("Accounting" ↔ "Bookkeeping"), remembered; "Stop counting these" undoes it.
  - [x] "Did you mean …" when a typed skill is close to one on the map (task, project and person forms).
  - [x] With a Claude key, Claude's "similar" suggestions still count, unless the owner said no.
  - [x] Browser tests at Mac, iPhone and iPad size.
  - [x] Tester (7 bugs, all fixed) and privacy review (pass; 2 small fixes made); full test run.
- [x] 1.2 AI without a key: "Use my own AI chat (free)".
  - [x] Main AI option when no key is set; the API key moves under "Advanced" in Settings; "Fill it in myself" stays.
  - [x] "Copy for my AI chat": text plus instructions to reply only with JSON in our format (project, dates, description, people, roles, skills with level, example), with an example; nothing invented, unknown fields empty.
  - [x] Notice before copying: "This text goes to the AI chat you choose. Leave out anything private." No contact details, photos or private notes are added automatically.
  - [x] "Paste the answer": accepts extra text and code marks around the JSON; plain-words explanation when it cannot be read; the original text is never lost.
  - [x] Opens the existing "check what was found" screen; nothing saved until confirmed.
  - [x] Same route for splitting a task into skills and for changing a message's tone.
  - [x] The pasted answer is untrusted: every field checked, never run as code or HTML.
  - [x] On iPhone, the text and the current step survive a page reload while switching apps.
- [x] Approved by the owner on 24 Dec 2026; committed on `stage-1` and merged to main.

### Step 2 · New design (branch `design-polish`), built in two parts, stopping after each
Look and layout only; no working feature is removed without asking. Before and after screenshots, laptop and iPhone size.
- [x] Part A: colours, dots, bridges, circle layout and the Circles / People switch. Built 25 Dec; 737 browser tests + 5 speed tests + 175 unit tests pass; privacy review PASS.
  - [x] Colours for dark (default) and light from the spec; the whole app follows one setting, dark by default (replaces 1.8). The owner's own colour changes are kept. Note: existing installs keep their saved "Same as device"; only new installs start dark.
  - [x] Dark: a sparse, still field of tiny stars instead of the dot grid; light: none.
  - [x] Font Inter (already bundled in public/fonts: no external fonts).
  - [x] Glow only for me, bridges and the selected person; gold only for me, bridges and bridge text.
  - [x] People: flat dots, strong tie about 20 px, others 15 px; not in touch for a year: 13 px outlined dot, name in quieter text, not faded. Owner OK (24 Dec): influence and "knows many" no longer change the size.
  - [x] Two relationship types split the dot in halves, more in equal slices (replaces the split ring). Replaced on 26 Dec by the circle colours below.
  - [x] Bridge: 36 px, photo or initials, gold ring, soft gold glow, name always shown; gold line to the edge of a second circle. From 26 Dec a bridge is only someone who links two circles through who knows whom; being in two circles is shown by colours (below).
  - [x] Tap area at least 44 px where there is room; where dots are closer, a tap picks the nearest person.
  - [x] Circles view (default): circle name and count, dots without names, one gold line per bridge.
  - [x] People view: same positions, first names (plus surname initial when two share a first name in one circle), gold lines to each person a bridge connects.
  - [x] Zooming in shows names (phone and laptop, the switch follows); tapping a circle zooms to it; zooming further shows photos.
  - [x] Positions never change between views; moves about half a second, instant with reduce motion.
  - [x] Circles: soft fill stronger at the edge, thin border, name and count above; never touching; names never cover a circle or button.
  - [x] Laptop: full width, circles around me; phone: two loose columns; more circles than fit: smaller first, then panning. Test 3, 8 and 15 circles.
  - [x] Links between other people thin and faint.
  - [x] (Owner OK, 24 Dec: the extra explanations of the old legend stay behind "What you see" next to the key.) Screen furniture: top left "60 people, 8 circles, 2 bridges"; top centre the switch; top right menu; bottom centre "Add a project" and "Get help with a task"; colour key bottom left on a laptop, in the menu on a phone.
  - [x] Drag and drop between circles and its Undo keep working; "Simple map" still works.
- [x] Part A addition (owner, 26 Dec): people in several circles. Replaces earlier instructions about people in several circles and the "two relationship types" rule in network-map-design-spec.md.
  - [x] A dot shows the colours of all the circles the person belongs to, plus any extra relationship type the owner gave them. One colour: plain dot. Two: halves. Three: equal slices.
  - [x] Never more than three slices; the home circle's colour always first.
  - [x] A small "+1" or "+2" for circles the colours cannot show: a second circle of the same colour, or a fourth circle and beyond.
  - [x] Dots with two colours about 22 px, three colours about 26 px; a thin dark gap between slices (clear for colour-blind people).
  - [x] Not in touch for a year: the same colours as an outline ring instead of a filled dot.
  - [x] Each person appears once, in their home circle, near the edge facing their other circle where possible.
  - [x] Tapping the person lights up all their circles and shows a faint outline of them in each one; the profile lists every circle by name.
  - [x] Tapping a circle highlights all its members, including those whose home is elsewhere.
  - [x] A circle's number counts all its members; the total at the top counts each person once.
  - [x] One faint line between circles that share members; tapping it shows how many and who. Circles never overlap.
  - [x] Gold only for me and bridges. A bridge is only someone who links two circles through who knows whom (owner's decision, 26 Dec); being in two circles no longer makes someone a bridge, and the gold line from a person to their second circle goes.
  - [x] Test with a person in 1, 2, 3 and 5 circles, and in two circles of the same colour, on laptop and iPhone, dark and light.
  - Built 26 Dec. Also: a bridge's gold lines to the people they know now show in both views (the gold line to a circle's edge is gone); tapping a line between circles shows the people in both on the map and in a card; tapping a bridge also lights the circle they link to. In the sample, Ned Forge is no longer a bridge (he is in two circles; nobody he knows links them), so it has one bridge, Lena Berg.
- [x] Stop: screenshots → approved by the owner on 25 Dec 2026; committed on `design-polish`. Kept as approved: Open: "Other" grey and "Community" green are hard to tell apart for red-green colour blindness.
- [x] Part B: the profile panel, then the other pages. Built 25 Dec: one profile for the map panel (400 px right / 60% sheet on a phone) and the full page; "Ask <name>" starts a task for that person (owner's choice); everything else under "More about"; notebook lines and margin removed; pages, pop-ups and guide cards in the panel colours. 739 browser + 5 speed + 175 unit tests pass.
- [x] Stop: Part B screenshots → approved by the owner on 25 Dec 2026; committed on `design-polish`. Not built: pulling the phone sheet up to full height (it scrolls inside, at most 60% of the screen).
  - [x] Profile: 400 px panel on the right on a laptop with the map moved so the person and links are in view; bottom sheet on a phone that pulls up to full height.
  - [x] Order: photo or initials, name, relationship and circle; for a bridge one gold sentence ("Your only recorded link between …") only when recorded links support it; Ask, Call, Email (Call and Email only when they exist); four ratings as five short bars with "4 of 5" and last in touch; Good at, Projects together, Knows as chips; closed "More about" with everything else, including Edit.
  - [x] People not linked to the selected person are dimmed; normal on close. Tapping a chip or another dot switches the panel; Escape or close closes it.
  - [x] Projects, People, Tasks, Settings and forms in the same colours, buttons and font; no ruled notebook page or red margin line.
  - [x] "i" explanations and guide cards in panel colours, never a white card on the dark map.
- [x] Before calling it done (25 Dec): screenshots laptop and iPhone, dark and light, 5, 60 and 300 people; text contrast at least 4.5 : 1; relationship colours distinguishable in a colour-blindness simulation; no more processing when still than before; all tests pass. (Colour-blindness: "Other" and "Community" stay hard to tell apart, kept as approved.)
- [x] Stop: screenshots → approved 25 Dec 2026.

### Step 3 · The rest of stage 1, in the new design
Each problem reproduced before it is fixed, with an automatic test.
- [x] 1.3 First launch: on the empty map "Add my first project" and "Look around a sample network"; the sample clearly labelled while open, kept apart from real data, removed with one tap; "Your map will grow here…" moved off the glow. Built 25 Dec: sample projects are marked as the sample; while it is open a bar says so with "Remove sample". Saving a first real project or a new person removes the sample first (the screens say so); "Remove sample" never touches real data. The backup reminder waits for real data (part of 1.7). With nobody in the app, "Get help with a task" is under Menu → Tasks. 759 browser + 5 speed + 178 unit tests pass.
- [x] 1.4 After saving a project, back to the map: new people appear one by one, with "3 people added from Autumn workshop". Built 26 Dec: saving goes back to the map; the new people fade in one by one (instant with reduced motion); a note for 10 seconds, and the backup reminder waits for it. The lines from you to them appear at once. 759 browser + 5 speed + 178 unit tests pass (one load-sensitive timing test passed when run again).
- [x] 1.5 Projects in the menu: newest first with dates and people; open to edit; "Show on map" highlights its people. Built 26 Dec: Projects first in the menu; a project page has Edit (name, what it was, dates) and Show on map (its people and their circles stay bright, a card with the name and count). Not built: changing who took part (done on each profile). 769 browser + 5 speed + 179 unit tests pass.
- [x] 1.6 Search in People by name, skill, circle and project; filters for circle, relationship and "not in touch for a year". Built 26 Dec: one search box (every word must match; second circles and kinds of relationship count), Circle and Relationship lists, "Not in touch for a year", a count with "Clear search"; the search stays while a profile is open, until a reload. Not searched: notes and contact details. 771 browser + 179 unit tests pass (4 iPhone tests failed under load and passed 3 times each alone).
- [x] 1.7 Calmer pop-ups: backup reminder only with real data, and after "Later" wait 7 days or 10 new people; never two explanations at once (guide card and "weak tie" on a phone). Built 26 Dec: "Later" on the backup reminder is remembered over a reload and lasts 7 days or 10 new people; "Delete all" resets it. An explanation never opens by itself while a guide card is on screen; it opens on a later visit. Tests updated where they expected the reminder again after a reload.
- [-] 1.8 One look: replaced by the design spec (step 2).
- [x] 1.9 Small fixes: "Fill in your project" instead of "Check what was found" in the manual form; "4 of 5" on the relationship bars; "Knows" as chips; gold link to a bridge's second circle (Ned Forge); an in-app confirmation for "Delete all people and projects" that offers a backup first. Built 26 Dec: the form you fill in yourself says "Fill in your project" and skips the "Check what was found" guide card; "Delete all people and projects" asks inside the app with "Save a backup first", "Delete everything" and "Cancel". "4 of 5" bars, "Knows" chips and the gold bridge link were already done by the design. 787 browser + 179 unit tests pass (2 failed under load and passed 3 times each alone; a layout check now measures tick boxes by their 44 px label row).
- [x] 1.10 Protect the data: ask for permanent storage after the first real project and show the result in Settings; check what else is published under the same github.io address and explain what a separate web address would involve. Built 26 Dec: asked after the first real project or new person (no longer at every start, never for the sample); Settings says whether the browser agreed. Only network-map is published under mshaymardanov.github.io; what a separate address would involve is in docs/decisions.md. Not done: moving to another address.
- [x] Stop: preview → OK from the owner on 26 Dec.

### Step 4 · Help and hints (after the design and the rest of stage 1; do not start before then)
- [x] Replace the four guide cards with short hints that appear when useful, reusing the guide texts where they fit.
- [x] Sample network: a small checklist of three things to try (tap a bridge, find someone for a task, open a profile), closable at any time.
- [x] Hints: one short sentence each, at most one per visit, never two on screen, never over a text box or the main buttons; each shows once, only if that feature has not been used yet.
- [x] First hints: tap a gold ring to see what it connects (first bridge); drag a person to another circle (two or more circles); add who knows whom to find more bridges (after 10 people); save a backup (after the first real project).
- [x] Empty pages explain what belongs there and offer one button to start.
- [x] Help page in the menu: add a project, use my own AI chat, find help for a task, read the map, back up and restore, install on iPhone, what happens to my data. At most five short steps each, with a search box.
- [x] Settings: "Show hints" on or off, and "Show all hints again".
- [x] "i" buttons stay, but open only when tapped (no longer shown once by themselves).
- [x] Works offline; nothing about how the app is used is sent anywhere.
- Built 26 Dec: hints count as seen after 1.5 s on screen or when closed; on a phone a map hint goes by itself after 8 s, as the map may be at its smallest; the sample checklist sits inside the sample bar, folded at first. Tester and privacy reviewer checked it; their findings are fixed.

### Small fixes after the tester's walks (26 Dec, branch `small-fixes-2`)
- [x] "What you see": the long explanation folds under "How to read the dots and lines", so the map stays in view on a phone.
- [x] A map with a dozen people or fewer shows every first name; no "0 circles" when there are none.
- [x] At 320 px the map may shrink further before it pans, so the whole sample fits above the buttons.
- [x] Search boxes on People and Help: a 44 px "Clear the text" button instead of the browser's small one.

### Stage 2 · Make the map answer questions (the owner said go on 27 Dec 2026; branch `stage-2`, one step at a time)
- [x] 2.1 Ask the map: the task stays on the map (side panel on a laptop, bottom sheet on a phone); the map dims and helpers light up by match; tap a skill to see its people; skills nobody has shown as gaps with the best route; every suggestion gives its reason; "may know someone" only from recorded reach, circle or project.
  - Built 27 Dec: a saved task opens on the map; panel on the right on a laptop, lower half on a phone; strong matches full bright, the rest half; skill chips; gaps with the first route; "See the full list" keeps the task page, which has "Show on the map". "They may know someone" now lists only people with matching reach, a project or a circle, on the task page too; with no reason it says so. After the owner tried it on an iPhone: the panel is solid (no map labels showing through), and "Fold the list" turns it into a small bar so every helper fits above it.
- [x] 2.2 "Do they know each other?": one light question at a time, Yes / No / Not sure, at most five in a go, always skippable; pairs that would change a bridge or gap first; three stored states, unknown is never "no".
  - Built 27 Dec: a card on the map, from the menu ("Do they know each other?"); stage 2.3's insight line will offer it by itself. The two people light up. Pairs come from two drawn circles no link joins yet, circles linked to nothing first, so every yes makes a bridge. Yes adds a link; No and Not sure go in a new table `pairAnswers` (database version 3, a new table only); Not sure is asked again after 90 days. In backups; an old backup without the table still restores. Not yet: pairs that would change a gap in a task.
- [x] 2.3 One insight when the app opens: one quiet line, at most one new a day, tap lights up the people, dismissable and can be turned off; single link, quiet group and introduction types; recorded facts only; on the device.
  - Built 27 Dec: a line under the counts at the top of the map (under the sample bar when it shows), the same all day, a new one at most once a day, another kind than yesterday's when there is one. Tap: a single link or quiet group lights its people; an introduction asks "Do they know each other?" for that pair; when half or more of the circles have no recorded link, the line offers the 2.2 questions instead. ✕ hides it until tomorrow; Settings → Hints → "Show one insight a day on the map". Worked out on the device; which one was shown is kept in this browser only (not in backups). It hides while another card (backup, check back, reconnect, moved) shows. Hints come first: the line waits while a hint shows. It sits under the counts and the sample bar, measured, so the checklist never hides under it.
- [x] 2.4 Introduce two people: two short messages asking each one first; the introduction only after both agree.
  - Built 28 Dec: "Introduce them" from the insight's "Do they know each other?" card ("No: introduce them") and from the weekly introduction card ("Help me introduce them"). A screen with two messages to copy, one to each person, then what each said (Yes / No / No answer yet). The introduction message shows only after both said yes; "I sent the introduction" adds the link and lights the two on the map. An introduction under way shows on both profiles with "Continue". Nothing is sent by the app and no AI is used. New table `introductions` (database version 4, a new table only), in backups; an old backup still restores; deleting either person removes it. A no ends it (no longer shown as under way). Starting from the weekly card counts as acting on it, so the card does not come back that week.

### Fixes to do (from the owner's device checks)
- [x] "Copy for my AI chat" when adding a project did not copy on the owner's iPad (reported 28 Dec). Find out why on iPad Safari (clipboard permission or the copy coming after an await) and fix it; the "copy it yourself" fallback should show when it fails.
  - Fixed 28 Dec: the iPad used the plain-http preview, where Safari has no clipboard. The button now uses the older copy command as a fallback (the one the Ask page already had, now shared from `ChatRoute.tsx`) and still shows the text to copy by hand if that is refused. Test in `ai-chat-edge.e2e.ts`. Owner confirmed it copies on the iPad; live on main.
- [x] Tidy-up 28 Dec (owner said yes): full test run after 2.4 (901 passed; the 4 that failed were timing checks under load and passed alone); offline from the home screen is covered by the "server stopped after first load" tests.
- [x] Names cut off at the screen edge on phones: a name takes a side where it stays on screen first; a long name with no room on screen shows the first name; a name that still runs past the edge is pushed back in. Test `names-edge.e2e.ts`.
- [x] Sample skill levels: each skill now has people at every level (before, everyone with one skill had the same level, so Budgeting never had a full-bright helper). Test in `ask-the-map.e2e.ts`.
- Left as it is: on a crowded phone map the bottom circle can sit behind the buttons until you pan; making the map smaller made names too small to read.

### Stage 3 · Depth (the owner said go on 28 Dec 2026, after the tidy-up; branch `stage-2`, one step at a time)
- [x] 3.1 "Before you meet" on a profile, without AI.
  - Built 28 Dec: a fold-out "Before you meet" on the profile page: last in touch, projects together (with their role), what they are working on, what you asked them (skill, date, task, their answer, thanked or not, with "I thanked them"), and one thing you could bring: a thank-you that is owed, else what they are working on, else news since the latest project together, else a question to ask. From recorded facts only; no AI, nothing sent, nothing new stored.
- [x] 3.2 "What if we lost touch?" on a bridge, with one practical step.
  - Built 28 Dec: on a bridge's card on the map, "What if we lost touch?" lights up the circles that would have no recorded link left and fades the bridge. The card says which circles come apart and gives one step: get to know someone the bridge knows over there (the closest to you first), with a button to open them. Only what was recorded; nothing on the map changes; nothing stored or sent. Not on the full profile page (the map is where it shows).
- [x] 3.3 Time travel slider by project dates, clearly about recorded projects only (checked on iPhone).
  - Built 28 Dec: Menu → "Time travel" opens a card on the map with a slider, one step per month in which a recorded project started (or ended, when it has no start), starting at today's end. Moving it back lights only the people who had been in a project by then; the card says the month, how many people from how many projects, and which projects started that month. It says plainly that it shows recorded projects only and how many projects have no date and are left out. With no dated projects it says so. Nothing stored or sent.
- [x] 3.4 Five-minute review every three months (checked on iPhone).
  - Built 29 Dec (the owner asked to continue the plan without stopping): every three months a card on the map, after the other cards and never for the sample, offers "Five-minute review" (Start / Later, a week). Menu → "Five-minute review" any time. Up to ten people who may be out of date (no recorded contact for a year or more or none at all, or a "working on" older than six months), oldest first, one at a time: Still in touch (last contact today), Update (the edit form, then back to the review), Remove (asks first), Skip. When the review was started is kept in this browser's settings, not in backups; no database change.
  - Checked: privacy reviewer all pass; tester found 3 bugs from one cause (progress kept in memory went stale after leaving by the top button, deleting from the edit form, or Delete all / restore). Fixed: progress is kept only for Update and back, any other way in starts afresh. Also fixed: a quick second tap, the deleted message, focus at the end, no menu entry with the sample, the card's real count.

### Project search (branch `project-search`, four stages, stop after each; nothing pushed until the owner says "publish")
- [x] Stage 1 · Search what people did (checked on iPhone): for each needed skill, people whose role or example in a project shares a meaningful word with it (the word rules behind `closeWording`, without general project words; short words in capitals such as VR count, EU and WP do not), also people not in touch for a year. Shown after matches and close matches under "From what they did" on the map panel and the task page, one row per person with the words, the project and its year; half bright on the map; the skill is no longer a gap. "Yes, they can do this" gives the skill at level 2 with what they did as the example, with Undo. Close matches on the map panel show names with Yes / No, and "Show N more". When nothing is found: "Look through what everyone did". The People search finds roles and examples. No database change; nothing new is sent to the AI.
  - Checked: privacy reviewer all pass; tester's fixes made: a short word counts only in capitals in what they did too ("IT" no longer finds "Did it all"); after "No, not this" for a close skill its people do not come back under what they did; a role of only general words ("Team member", "Partner") is skipped; each person counted once; the button's spoken name starts with its visible words. Full run: 969 passed; the 5 that failed passed alone except the older iPhone drag check.
- [x] Stage 2 · Show projects on the map (checked on iPhone): a third button on the map switch, "Circles · Projects · People" (the other option was a toggle in the counts line; the switch was chosen because it keeps one place for how the map is shown and fits at 320 px). Grouped by project, each project is a circle with its name and number of people; each person once, in the latest project shared; circles that share people get the faint line as before; worked out from projectMembers, only the choice is kept in settings. Repeat partners stand out by size and a number (2 projects about 22 px, 3 or more about 28 px with the first name always shown, at most 5 such names: most projects first, then latest); bridges keep their look with the number after the name ("Lena · 4"); not in touch for a year: outlined, the number in the relationship colour. Tapping someone shows their other projects as outlines and the card lists "N projects together". Dragging changes nothing in this view. The 12 latest projects are circles; people whose latest project is older sit in "Earlier projects". People page: order "Most projects together" with the number on each row. "1 circle" for one (Stage 4.3 done here).
- [x] Stage 3 · Add a project quickly without AI (checked on iPhone): "Read as a list (no AI)" under the text box, with the format and an example. First line: project and years; then one person per line: name, organisation, what they did (into the role, no skill needed); commas, semicolons or tabs; a header row is skipped. Emails, phone numbers and links are taken out before anything is read and are not kept in the project text. Text that cannot be read stays, with the format explained. On the check screen people read from a list or by AI are folded to one line (tick, name, organisation · what they did, Change); someone stays open only when the app holds a person with the same name, so you confirm it. Titles (Dr, Prof, Mr, Ms, Mrs) are ignored when finding the same person and for first names on the map, buttons and messages; the name is kept as typed.
- [x] Stage 4 · Small fixes and rehearsal (combining checked on iPhone; the backup reminder buttons by tests only): on a profile, "This is the same person as…" combines two people after a confirm, keeping projects, skills (the higher level), contacts, asks, links, circles and notes, in one transaction. The backup reminder carries "Add a project" and "Get help with a task". Counts say "1 person", "1 project", "1 skill". The task example is a work task; the Help page covers lists, the projects view, "From what they did" and combining people.

### Small fixes, 31 Dec (owner said to keep working without confirmation)
- [x] Undo after "Yes, they can do this" stays after leaving the page (checked on iPhone). Projects view: wording about projects and circles; a project whose people all moved on keeps its circle.
- [x] A skill first saved in small letters takes the spelling with capitals ("vr", then "VR": VR), never the other way. Zoomed far out, circle names never cover each other: one without room waits until you zoom in. The iPhone drag test dropped behind a card: it now drops only where the map is.

### Not to build yet
World map, LinkedIn import, cloud sync, public business card, organisation mode; any score for a person or the network; more profile fields.

### Checks for every stage
0, 1, 5, 60 and 300 people; dark and light; laptop and iPhone size; tap targets at least 44 px with all circles open; keyboard and reduce motion; nothing leaves the device without a button that says so; a test for each stage 1 fix; back up (or tell the owner to) before a database change, and check that an old backup still restores.

## Project skills to write as we go
- `add-screen`: new screen + route + strings + test.
- `add-i-term`: glossary entry + i-button + first-time display.
- `add-ai-action`: new AI button with its notice, going through `client.ts`.
