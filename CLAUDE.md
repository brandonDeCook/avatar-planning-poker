# Avatar Planning Poker

3D planning poker in first person: build an avatar, sit at a table (tavern
or outdoors), play cards face down, reveal together.

## Stack (same as Nightfall Keep)
- **Frontend**: Three.js 0.187 (JavaScript, ES modules) + Vite in `/client` (dev port 3200)
- **Backend**: Node.js 22 + Express + Socket.IO in `/server` (dev port 5200), event-driven (a 200 ms tick only for rooms with a monster fight in them)
- **Shared**: `/shared`: protocol.js (events), decks.js (cards, summaries), avatar.js (avatar data, name cleaning), constants.js (limits, scenes, emotes, monster events), battle.js (the monster fight, pure)
- **Assets**: Quaternius Universal characters/outfits/animations + Fantasy Props, Medieval Village and Stylized Nature MegaKits, all CC0, plus the user's Mixamo clips retargeted onto that skeleton (scripts/retarget.js) and the monsters (the user's orc warrior and bone dragon packs, cut down by the importer) (docs/assets.md). `client/scripts/import-assets.js` turns art/raw/ into the committed `client/public/models/`
- **Tests**: `node --test` in every package
- **Deploy**: client → Azure Static Web App, server → Azure App Service, Bicep in `/infra`, GitHub Actions

## Docs (read before changing behaviour)
- `docs/PLAN.md`: architecture, hosting, risks
- `docs/roadmap.md`: the chunks (M0–M6)
- `docs/game-design.md`: the rules, the user's decisions, every number
- `docs/testing.md`: **mandatory** testing rules
- `docs/assets.md`: the packs, links, tiers, where raw files go
- `docs/deployment.md`: Azure setup

## Project structure
```
/client   src/main.js (game or ?gallery), game.js (wiring), net/connection.js (socket, rejoin token), ui/ (title, hud, battleHud, format, profile, dom),
          render/ (tableView: the room in first person; scenes: tavern + outdoors; avatarModel: a real avatar; battleView: the monster fight;
          avatarPreview: the title's turntable; models: loading; seats: layout; cardFace, labels), gallery.js
          scripts/import-assets.js + asset-list.js (art/raw/ → public/models/)
/server   app.js (transport, rate limits, per-player views), lobby.js (codes, tokens, cleanup), room.js (the rules, pure)
/shared   pure code both sides import
/infra    Bicep: Static Web App + App Service + monitoring
```

## Conventions
- The server is the only authority; each player gets `room.view(theirId)`: never send a card before the reveal.
- Pure logic takes `now` (ms) as an argument; no timers in room.js / lobby.js.
- Bump `PROTOCOL_VERSION` when a payload changes shape.
- Comments explain why, in plain words; match the surrounding density.
- Commit only after the user signs off a chunk.
