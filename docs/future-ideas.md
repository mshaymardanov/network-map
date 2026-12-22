# Future ideas (held back from version 1)

The data model keeps room for these; no UI in version 1.

## From the brief and spec
- LinkedIn data export import (jobs → timeline, connections matched by company and date).
- Give-and-take tracking on the profile.
- Weekly reconnect nudges (at most one a week, with a concrete reason).
- Introduction suggestions (two contacts with shared interests who don't know each other).
- "I can help with" offers; "Something you could offer back" on the focused ask.
- Connecting like-minded people across users; double opt-in introductions.
- Let contacts confirm or correct their own skill profile.
- Cloud sync across devices.
- Advice on expanding the network for a particular task.

## Decided during the interview
- In-app mic button for speaking a project (needs on-device speech or a privacy notice for Google/Apple processing).
- Gradual timeline prompts ("Shall we go back to 2024?").
- Showing kinds of help (House) and career resources (Hirschi) on the profile (already stored).
- ESCO skill taxonomy mapping (field `taxonomy reference` already exists).
- Password-protected backup file.
- Finnish interface (text already in one file).
- Small server between the app and Claude, so people without their own key can use it.

## Asked for later
- Profile photos: add a photo to a person's profile, from the camera or photo library. Resized and compressed on the device (about 256 px) so storage and backups stay small. Stored on the device only, included in export and backup, never sent to Claude. Shown inside the person's ball on the map, with initials when there is no photo.
- Open several circles at once: any number of circles open at the same time, not just one, to compare the networks in different groups. An "Open all / Close all" button shows everyone and who is in which circle.
- Drag people between circles: dragging a person only moves them on the screen, unless they are let go inside another circle's cloud. Then they move to that circle, with "Moved [name] to [circle] · Undo". Changing the circle from the profile stays as it is.
- World map: mentioned with the night-network mood reference (see `design-notes.md`); what it shows is still to be described.
