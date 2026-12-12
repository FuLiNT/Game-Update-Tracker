# Game Update Tracker

Shows when your Steam, Riot and Epic games were last patched and what changed. English and Turkish.

- **Import installed games** reads the local files of Steam, Riot and Epic. You can also search by name (Steam and Riot) or paste a Steam store link.
- Riot (League of Legends, VALORANT, Teamfight Tactics): patch notes come from Riot's own news pages. A redesign of those sites would break this.
- Epic has no patch note source. A changed installed version counts as an update, and a game that is also on Steam shows its Steam notes.
- An update is a Steam announcement the developer tagged as patch notes. Other announcements are listed separately. A game whose developer does not tag patches may show none.
- Notifications need "Keep in the tray" in Settings.
- No account or API key. Data stays in `%APPDATA%\game-update-tracker`.

## Develop

    npm install
    npm test
    npm start
    npm run dist    # portable exe in dist/

Store search and app names use Steam store endpoints that Valve does not document; they may change.
