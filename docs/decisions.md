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
| 2026-12-21 | First three design options rejected as too plain; two new ones made from the user's direction | Map should be the whole home screen, in the spirit of Kumu and Obsidian's graph view |
| 2026-12-21 | Map fills the home screen, floating buttons only; Tasks, People and Settings move to a menu | Keeps all focus on the map |
| 2026-12-21 | Person gets `relationshipType` (work, family, friends, community, other); colour = type, thickness = tie strength | A work colleague can still be a strong tie |
| 2026-12-21 | Relationship colours are separate sets for light and dark, checked for colour-blind readers | One set does not work on both backgrounds; user can still change them |
| 2026-12-21 | One design direction: Inter everywhere, gradient background, glowing nodes with initials, soft shadows, gentle movement | Earlier options felt flat and their fonts were disliked; notebook feel stays only in small details (dot grid, ribbon, margin line, dotted rules) |
| 2026-12-21 | Inter is bundled in `public/fonts/` (SIL Open Font License), never loaded from the internet | Privacy rule: no external fonts |
| 2026-12-21 | Design accepted: `public/design-options.html` is the reference for real screens until the map is built | User's choice |
| 2026-12-21 | Person gets optional `contacts` (phone, email, link), several allowed, tappable on the profile | User's request; never sent to the AI unless the user chooses |
| 2026-12-21 | Phone numbers, emails and links are taken out of pasted project text before sending, unless the user ticks a box | Follows from the rule above: pasted text often contains email signatures |
| 2026-12-21 | "Dormant" is worked out from the last contact date, not stored | A stored flag would go out of date by itself |
| 2026-12-21 | Settings and the API key live in localStorage, people and projects in IndexedDB | Backup reads only IndexedDB, so the key cannot end up in a backup |
| 2026-12-21 | Record ids are numbers | Short to send to the AI; `crypto.randomUUID` is missing when testing over plain http on the phone |
| 2026-12-21 | Claude is called with Anthropic's official SDK, loaded only when the AI button is pressed | Handles retries and errors; keeps the first load small |
| 2026-12-21 | Anthropic's automatic fallback is on: a text wrongly declined by a safety filter is retried on another Claude model | Fewer dead ends; the text still goes only to Anthropic |
| 2026-12-21 | PDFs are read with the "legacy" build of pdf.js | Also runs on older iPhones and iPads |
| 2026-12-21 | The published page carries a content security policy: it can connect only to its own site and api.anthropic.com | Backs up the privacy rule; does not cover the PDF worker or service worker |
| 2026-12-21 | Contact-detail removal prefers removing too much over too little, and the notice says it can miss some | No filter finds every way of writing them |
| 2026-12-21 | Same new name in several projects = one person; twice in one project = two people | Fits CVs and still allows namesakes |
| 2026-12-21 | The map is SVG drawn by our own code; d3-force only decides positions | Keeps the accepted look; the drawing stays reachable by keyboard and screen reader |
| 2026-12-21 | Above 50 people each circle is one ball; a person who is the only link between two circles stays visible next to it | The bridge is the insight the map is for, so grouping must not hide it |
| 2026-12-21 | People from the same project are drawn as knowing each other | No extra typing; links can also be added by hand |
| 2026-12-21 | Deleting a person also deletes the original text of their projects | No screen shows that text, so the user could not remove the person from it |
| 2026-12-21 | A phone field with two numbers, an extension or a service code is shown but not tappable | Guessing could call the wrong person |
| 2026-12-21 | Cards sit at the bottom on narrow screens and on the right from 700 px | The chosen person is never behind their own card |
| 2026-12-21 | Profile pictures are planned for later (`docs/future-ideas.md`) | User's request |
| 2026-12-21 | For a task, Claude gets only the task text and the names of skills people have; matching and ranking happen on the device | Less than first planned (no person ids), and results stay up to date when people change |
| 2026-12-21 | Ranking = skill level, plus 2 for the tie that suits the kind of task, minus 1 for a similar skill; people not seen for a year are listed apart | Simple enough to explain in one sentence on screen |
| 2026-12-21 | "Second degree" in version 1 = someone you know who can put you back in touch, or who may know someone | The app holds only people the user knows |
| 2026-12-21 | Skill names nothing uses any more are deleted | They would stay in backups and could be sent to Claude later |
| 2026-12-21 | The first draft of an ask is written on the device; Claude only changes the tone | Works without a key, and nothing is sent until the user chooses a tone |
| 2026-12-21 | Before a tone change, the person's name and contact details are swapped for marks and put back afterwards | Claude does not need to know who the message is for |
| 2026-12-21 | Advice is suggested until 3 asks have helped; after that a small piece of help. A bigger favour can always be chosen | Start small, without locking anything |
| 2026-12-21 | "Copy message" logs the ask; "I did not send it" removes it. An answer moves "last in touch" to the day of the ask | One tap less, and people who answered no longer count as out of touch |
| 2026-12-22 | Guide cards sit at the top of their screen, not fixed at the bottom | The spec allows inline hints; a fixed card would cover the buttons the step is about |
| 2026-12-22 | Explanations exist for terms the app shows: strong, weak and dormant tie, second-degree contact, bridge, referral ask | Kinds of help, career resources and give and take have no screen in version 1 |
| 2026-12-22 | What has been seen of the guide is kept in the browser, apart from settings and backups | It is about this device, not about your people |
| 2026-12-22 | Profile photo: centre square, 256 px JPEG made on the device, stored as `photo` on the person; backups accept only such a JPEG (max 120 kB) | Keeps storage and backups small; a backup cannot bring in other images, links or scripts |
| 2026-12-22 | The map gets the "Constellation" look (night network: navy, glowing people, gold for you and bridges, corner panels with real numbers only); `design-options.html` removed | User's choice |
| 2026-12-22 | Several circles and kinds per person: `circle` and `relationshipType` stay as the home circle and main kind; new optional `otherCircles` and `otherTypes` hold the rest. Belonging to two drawn circles makes someone a bridge | No change for older data and backups; every screen that reads the home circle keeps working |
| 2026-12-22 | No lines from you on the map: closeness is shown by distance (close ties on the near side of their cloud, dormant at the far side and dimmer); tapping you shows your lines for a moment | User's choice: the lines added clutter, everyone is linked to you anyway |
| 2026-12-22 | Tie strength from four 1–5 ratings (time, closeness, trust, help). Overall closeness = their average; strong from 3.5. Old strong/weak become starting values (4,4,3,3 / 2,2,2,2) until the user saves their own | Keeps strong/weak/dormant working everywhere else; nothing to migrate |
| 2026-12-22 | Reach tags, influence 1–5, "can introduce you to", and "working on" with its date are optional and stay on the device. "Working on" is never sent to Claude; Claude only guesses the four ratings from project text, saved only when the user ticks it | Privacy rule: nothing extra leaves the device |
| 2026-12-23 | Reconnect nudge (milestone 17), worked out on the device, no AI. Overdue = longer than usual for their "how often" (weekly 14 days, monthly 60, a few times a year 240, rarely 365). A concrete reason (working on, reach, can introduce) comes first. One a week, nobody twice in 90 days, none in the first week of use (`nudgeFrom` in settings). Like the backup reminder, the card takes the place of the main buttons until handled or put off with Later | A new user should not be nagged on day one; one gentle card a week |
| 2026-12-23 | Introduction suggestions (milestone 18) share the one weekly card with reconnecting, taking turns (falls back to the other if none). A pair: both in touch (not dormant), not already linked, and one's "working on" (written in the last six months) shares a word with the other's skills, reach or "can introduce", or both have reach in the same field. "I introduced them" adds a link between them | Still one gentle card a week; worked out on the device, no AI |
| 2026-12-24 | Password-protected backup (milestone 19): optional, at least 8 characters, typed twice. AES-GCM 256 with a key from PBKDF2-SHA256 (600,000 rounds, random salt); the file keeps only `app`, `locked`, `salt` and `iv` in the open. The password is never stored; a forgotten one cannot be recovered. The backup reminder on the map still saves without a password | Browser's own Web Crypto, no new library; the password field only on Settings keeps the reminder one tap |
| 2026-12-24 | Stage 1.1: close skill names are found on the device by shared words (first 5 letters), ignoring general words such as writing, planning, running, making, managing. Close ones are shown under "Close match" until the owner answers. Answers ("counts", "not this", or a skill picked by hand) are stored by skill name in a new `skillPairs` table (database version 2), so they outlive tasks and skills; they are in the backup, and older backups without them still restore | Works without AI; word matching misses synonyms, so picking by hand is always possible |
| 2026-12-24 | Stage 1.2: "Use my own AI chat (free)" is the main AI route without a key. The app copies a prompt asking for JSON only; contact details are always taken out (names and contacts become marks for tone). The pasted answer is parsed as JSON only and every field is checked. Unfinished text and step are kept in localStorage until the screen is left (at most a day), so an iPhone reload while in the chat app loses nothing. The API key moves under "Advanced" | Most people will never get an API key; the chat route needs no network request from the app |
| 2026-12-26 | Stage 1.10: the app asks the browser to keep its data (`navigator.storage.persist`) after the first real project or new person is saved, not at start and not for the sample; Settings shows whether the browser agreed. The browser decides by itself (Chrome often from use or the home-screen icon; Safari keeps data of a home-screen app) | Asking with real data gives the best chance of a yes, and the user sees the answer |
| 2026-12-26 | Web address: every GitHub Pages site of one account shares `mshaymardanov.github.io`, so they share one browser storage space. Today only network-map is published there (checked 26 Dec). Rule: publish no other Pages site from this account. A separate address (a free GitHub organization, giving `<org>.github.io/network-map/`, or an own domain for a yearly fee) would be a new storage space: data moves only by backup and restore, and the app has to be pinned again. Not done | No other site can read the data while nothing else is published; moving is only worth it if something else must be published |
| 2026-12-26 | People in several circles: a dot shows their circles' colours (plus an extra relationship type), at most three slices, home circle first, "+1"/"+2" for the rest; one faint line between circles that share members. A bridge is only someone who links two circles through who knows whom; being in two circles no longer makes someone a bridge (replaces the 2026-12-22 rule) | Owner's choice: colours show belonging, gold stays for real links between groups |
| 2026-12-26 | New versions: the app looks for one each time it comes back into view, and switches to it only on the map with nothing open (otherwise at the next return), so nothing typed is lost. The check asks the app's own site (mshaymardanov.github.io) for its offline file; nothing about the person is sent | A pinned iPhone app can run for days without a fresh start, so it kept showing the old design |
| 2026-12-27 | Stage 2.1: a saved task opens on the map, and "They may know someone" lists only people with a recorded reason (reach, a project, a circle whose words match the skill) | The owner's next-steps file: no one is listed only for knowing many others. The full task page stays, one tap away. |
