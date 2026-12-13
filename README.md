# Game Update Tracker

[![Test](../../actions/workflows/test.yml/badge.svg)](../../actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

A Windows desktop app that shows when your games were last patched and what changed, across launchers. English and Turkish.

[Türkçe README](README.tr.md)

![The tracked games as cards](docs/screenshots/games.png)

## What it does

- One card per game with its latest patch note, and a "New" mark until you look.
- Patch notes and other announcements in a window, and an activity feed by day.
- Imports the games installed on your PC and shows when they were last updated there.
- Stays in the tray if you want, and notifies you about new patches.
- Drag the cards into your own order, pin or mute games, filter by launcher.
- A weekly patch chart, statistics and a command palette (Ctrl+K). Press ? for the shortcuts.
- Grid, list or large-card layout, a latest-patch banner and many effects, each with its own switch.
- Start installed Steam and Epic games; undo a removal.
- Add your Steam wishlist, search the stored patch notes, and choose where a game's notes come from.
- Per game, be told only about big updates; or get one weekly summary instead.
- Themes, accent colours, switchable effects, backup and restore.

![The activity feed](docs/screenshots/activity.png)

## Where the information comes from

| Games | Patch notes | Installed games read from |
|---|---|---|
| Steam | announcements tagged as patch notes; when those are missing or old, ones titled as an update | Steam's app manifests |
| League of Legends, VALORANT, Teamfight Tactics | Riot's news pages | the Riot client's files |
| World of Warcraft, Overwatch, Diablo IV, Hearthstone, StarCraft II | Blizzard's news | Windows' installed programs |
| Minecraft: Java Edition | Mojang's launcher feed (releases) | the `.minecraft` folder |
| GOG | each game's changelog | the registry |
| itch.io (name search or game page link) | the game's devlog posts | the itch app's default install folder |
| Epic, EA app, Ubisoft Connect, Rockstar, Xbox | none of their own; Steam's notes for a game with the same name | each launcher's folders or registry |
| Anything else | an RSS or Atom address you paste into the search box | |

Xbox games without a Steam namesake show Xbox Wire articles as announcements. No account or API key is needed.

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

Games and settings are stored in `%APPDATA%\game-update-tracker\tracker-data.json`. The app has no telemetry; it only talks to the sites above and the feeds you add.

## Known limitations

- "Big update" or "hotfix" is decided from the title alone, so it can be wrong.
- The wishlist has to be public, and is added 50 games at a time.
- Notes picked by title, for games without tagged patch notes, can be wrong. It can be switched off in Settings.
- For Epic and Xbox games without notes, a changed installed version is the only sign of an update; EA, Ubisoft and Rockstar games without a Steam namesake show nothing.
- Epic, GOG, EA, Ubisoft, Rockstar, Xbox and Battle.net detection of installed games has been tested with sample files only.
- A GOG changelog entry without a date in its heading is left out.
- itch.io games without a devlog show no notes; games installed outside the itch app's default folder are not found.
- Riot, Blizzard and the Steam, GOG and itch.io searches have no official public API; a redesign there would break those parts.
- Windows only.

## License

[MIT](LICENSE). This project is not affiliated with any of the games or companies it reads from. Game and company names belong to their owners.
