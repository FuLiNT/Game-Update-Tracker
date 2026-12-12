# Game Update Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native, in-session).

**Goal:** Desktop app tracking Steam game updates.
**Architecture:** Pure modules in `src/main` and `src/shared` (tested), thin Electron shell,
plain-DOM renderer.
**Tech Stack:** Electron, CommonJS, node:test, electron-builder portable.
**Spec:** `docs/superpowers/specs/2026-12-12-game-update-tracker-design.md`

## Global Constraints
As in the spec. No commits until the user asks.

## Review Focus
1. Steam unreachable or HTTP error for one game: others still refresh, old data kept, error shown.
2. Game with no patch notes: no fake update date.
3. First add of a game: its existing patches are not "new".
4. Broken or missing appmanifest / library folder: skipped, import still works.
5. Hostile note text or URL: rendered as text, only Steam https URLs opened.

## Tasks
1. `src/main/sources/steam.js` + `test/steam.test.js`
   - `plainText(bbcode): string`, `appIdFromInput(text): number|null`
   - `searchGames(query, deps): Promise<{appId,name,image}[]>`
   - `fetchNews(appId, deps): Promise<{patches: Item[], news: Item[]}>`, `Item = {id,title,url,date,text}` (date: ISO)
2. `src/main/installed.js` + `test/installed.test.js`
   - `installedGames(libraries): {appId,name,buildId,updatedAt}[]` (runtimes and redistributables excluded)
3. `src/main/store.js` + `test/store.test.js`
   - `createStore(file): {load(), save(data)}`; `sanitize(data): data`
4. `src/main/tracker.js` + `test/tracker.test.js`
   - `newGame(info)`, `applyNews(game, {patches, news})`, `isNew(game)`, `markSeen(game)`, `freshPatches(before, after): Item[]`
5. `src/main/handlers.js`, `ipcChannels.js`, `preload.js`, `main.js` + `test/handlers.test.js`, `test/ipc-contract.test.js`
6. Renderer (`index.html`, `renderer.js`, `styles.css`), locales + `test/i18n.test.js`
7. `package.json`, README; `npm install`, `npm test`, browser check, `npm run dist`

Each of tasks 1-6: failing test first where the module is pure, then code, then `npm test`.
