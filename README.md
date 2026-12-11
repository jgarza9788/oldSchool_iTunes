# oldSchool iTunes

A desktop music player that looks like classic iTunes and streams from **Jellyfin** and **Navidrome**. Runs on **Windows and Linux** (Electron + TypeScript + Preact). Built from the foundation of Bring Back Zune.

## Run

```powershell
.\run.ps1          # Windows (PowerShell); add -Clean to reinstall dependencies
```
```bash
./run.sh           # Linux; add --clean to reinstall, other flags go to Electron
```

Or `npm install` then `npm start`. Installers: `npm run dist:win` (on Windows), `npm run dist:linux`; output goes to `release/`.

First launch: click **Connect a Server**, or **Try the Demo Library** to look around offline (demo songs are silent).

## Pick your iTunes

**Preferences > General** (the gear, or `Ctrl+,`). Changes apply at once. Every version also has a dark mode: set **Appearance** to Light, Dark or Match System.

| | iTunes 4 (2003) | iTunes 7 (2006) | iTunes 10 (2010) | iTunes 11 (2012) |
|---|---|---|---|---|
| Look | Brushed metal, Aqua | Smooth grey | Flat grey, upright window buttons | White and flat |
| Navigation | Source list | Grouped sidebar | Grouped sidebar, grey icons | Tabs across the top |
| Library views | List with Artist / Album browser | List, Grid, Cover Flow | List, Grid, Cover Flow | Songs, Albums (open in place), Artists |

7 is the default. All of them use Mac-style window buttons.

## What's in it

- Song list with sortable columns, multi-select (`Ctrl` / `Shift`), right-click menu, drag songs onto a playlist
- Albums, Artists, search, Recently Added, Recently Played, Loved
- Playlists: create from the `+` button, the right-click menu, or the Up Next queue
- Up Next with a visualizer
- Genius mixes from a song, album, artist or your loved songs (uses your server's recommendations)
- Mini player (small, always on top)
- Change the artwork of an album, artist or playlist (on this computer only)
- Media keys / Windows media overlay / MPRIS

Keyboard: `Space` play / pause, `Ctrl+←/→` previous / next, `Ctrl+,` Preferences, `Esc` leaves the mini player.

## Privacy

The app talks only to the servers you add: no accounts, analytics or telemetry. Your password is used once to sign in and is never stored; only an access token (Jellyfin) or salted hash (Navidrome) is kept in `settings.json` in the OS user-data folder.

## Development

```bash
npm run check          # typecheck, lint, unit tests, UI smoke test
npm run screenshots    # every version's screens, offline demo, into ./screenshots
npm run probe -- jellyfin  http://host:8096 user pass
npm run probe -- navidrome http://host:4533 user pass
```

The UI checks use an installed Chrome or Edge; set `CHROME` to pick another.

```
src/core       Jellyfin + Subsonic clients, queue, Genius, settings, demo library
src/main       Electron main process: window, settings store, HTTP bridge
src/renderer   Preact UI (skins.ts = what differs per version, styles/ = one file per version)
```

## Known gaps

- Checked with the demo library only. **Not yet run against a live Jellyfin or Navidrome server**: run `npm run probe` first if something looks empty.
- No local music folders, genre browsing, star ratings (songs can be Loved), store or device sync.
- Playlists can be created and added to, but not renamed, reordered or deleted.
- Cover Flow and the column browser load up to 500 albums; an artist's song list covers up to 40 albums.

## Naming / assets

An independent, unofficial fan project, not affiliated with or endorsed by Apple. iTunes is a trademark of Apple Inc., so pick a different name before distributing publicly. It uses no Apple artwork or fonts: textures and icons are drawn in CSS/SVG, and Lucida Grande / Helvetica Neue are used only if already installed (Inter is bundled as the fallback).
