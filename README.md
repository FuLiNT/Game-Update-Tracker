# Game Update Tracker

[![Test](../../actions/workflows/test.yml/badge.svg)](../../actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

A Windows desktop app that shows when your Steam, Riot and Epic games were last patched and what changed. English and Turkish.

[Türkçe README](README.tr.md)

![The tracked games as cards](docs/screenshots/games.png)

## What it does

- One card per game with its latest patch note, and a "New" mark until you look.
- Patch notes and other announcements in a window, and an activity feed by day.
- Imports the games installed on your PC and shows when they were last updated there.
- Stays in the tray if you want, and notifies you about new patches.
- Drag the cards into your own order, pin games, filter by launcher.
- Themes, accent colours, switchable effects, backup and restore.

![The activity feed](docs/screenshots/activity.png)

## Where the information comes from

| Games | Patch notes | Installed games read from |
|---|---|---|
| Steam | announcements the developer tagged as patch notes | Steam's app manifests |
| League of Legends, VALORANT, Teamfight Tactics | Riot's official news pages | the Riot client's files |
| Epic | none of its own; Steam's notes when the game is also there | the Epic launcher's manifests |

No account or API key is needed.

## Run it

Requires Windows and Node.js 22 or newer.

```
npm install
npm start       # run from source
npm test        # run the tests
npm run dist    # build a portable .exe into dist/
```

The build is a single portable file of about 100 MB. It is not code-signed, so Windows SmartScreen may warn on first launch.

## Your data

Games and settings are stored in `%APPDATA%\game-update-tracker\tracker-data.json`. The app has no telemetry; it only talks to Steam and Riot.

## Known limitations

- A Steam game whose developer does not tag patch notes shows none, even if it was updated.
- For an Epic game without notes, a changed installed version is the only sign of an update. Epic support has been tested with sample files only.
- Riot has no news API: a redesign of its sites would break that part. The Steam store search is not an official API either.
- Windows only.

## License

[MIT](LICENSE). This project is not affiliated with any of the games or companies it reads from. Game and company names belong to their owners.
