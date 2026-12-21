# Network Map

A small progressive web app for mapping the people you work with, what each of them is good at, and who could help with a task. Think of it as a modern, private version of an old paper address notebook.

- **Projects, not contacts:** describe a project and the app picks out the people, their roles and skills.
- **A map, not a feed:** the app opens on a map of your people.
- **Get help with a task:** describe what you need, see who on your map has the skills, and draft a short, focused ask.

## Privacy

Everything stays in your browser on your own device. There is no server and no tracking. Export and backup save everything to one file you keep. AI features use the Claude API with your own key, only when you press a button that says so.

## Run it

```
npm install
npm run dev     # local server
npm test
npm run build
```

Pushes to `main` deploy to GitHub Pages: https://mshaymardanov.github.io/network-map/

No personal data belongs in this repository. Test data is made up.
