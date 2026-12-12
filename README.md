# Game Update Tracker

Shows when your Steam games were last patched and what changed. English and Turkish.

- **Import installed games** reads Steam's local app manifests. You can also search by name or paste a store link.
- An update is a Steam announcement the developer tagged as patch notes. Other announcements are listed separately. A game whose developer does not tag patches may show none.
- Notifications need "Keep in the tray" in Settings.
- No account or API key. Data stays in `%APPDATA%\game-update-tracker`.

## Develop

    npm install
    npm test
    npm start
    npm run dist    # portable exe in dist/

Store search and app names use Steam store endpoints that Valve does not document; they may change.
