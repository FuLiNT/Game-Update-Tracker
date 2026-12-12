# Game Update Tracker: design (approved 2026-12-12)

## Intent
A separate desktop app, the same kind as Mod Update Tracker, showing when the games a
person owns or follows were updated and what changed.

## Goals (version 1)
- Steam only.
- Games come in two ways: import the installed Steam games, or add by name or store link.
- An "update" is a Steam community announcement tagged `patchnotes`. Other official
  announcements are listed separately and never counted as updates. A game whose developer
  does not tag patches can miss one; the UI says "no patch notes" rather than guessing.
- Installed games also show when Steam last updated them on this PC.
- "New" badges, an activity feed, tray notifications, themes and toggleable effects,
  English (default) and Turkish.
- `npm test` passes; `npm run dist` builds a portable exe.

## Non-goals
Epic, GOG, Battle.net, Riot; downloading or installing updates; third-party news sites;
third-party build-id services; accounts or API keys; pushing or publishing.

## Approaches
- A (chosen): new clean project, copy only the parts of Mod Update Tracker that fit.
- B: copy the whole app and strip the mod code. Faster start, much dead code left.

## Data sources (verified 2026-12-12, no key)
- `https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=&count=&maxlength=0`
  with `feeds=steam_community_announcements`, plus `tags=patchnotes` for patches.
  `contents` is BBCode-like text.
- `https://store.steampowered.com/api/storesearch/?term=&l=english&cc=us` (undocumented;
  also returns soundtracks, so results are filtered).
- `steamapps/appmanifest_<appid>.acf`: `appid`, `name`, `buildid`, `LastUpdated`.

## Constraints
Electron, plain CommonJS, `node:test`, `contextIsolation`, `sandbox`, strict CSP (no inline
styles), matching locale key sets, rate limiting, backup rebuilt from a whitelist, no
remote HTML in the renderer (notes are converted to plain text).

## Addendum: Riot and Epic (approved 2026-12-12)

Supersedes the non-goal about Epic and Riot.

- Games are identified as `steam:<appid>`, `riot:<lol|valorant|tft>` or `epic:<AppName>`;
  older data with only an app id is read as Steam.
- Riot: the `__NEXT_DATA__` JSON of each game's official `news/game-updates` page, in the app
  language. An article whose address contains `patch-notes` or `patch-<number>` is a patch;
  other links to the same site are announcements. Installed games come from
  `%ProgramData%\Riot Games\Metadata`.
- Epic: no patch note source was found, and the Fortnite news site blocks automated
  requests, which is respected. Installed games come from the launcher's `.item` manifests;
  a changed version counts as an update. A game with exactly the same name on Steam takes
  Steam's notes.
