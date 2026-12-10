# Plan

## Architecture

```
client/  (Azure Static Web App)            server/  (Azure App Service, one instance)
  title.js  name, look, create/join          app.js    Express /health + Socket.IO
  hud.js    hand, reveal, result, emotes       │  rate limits, one view per player
  tableView.js  three.js table + avatars    lobby.js  room codes, rejoin tokens, cleanup
  connection.js ── Socket.IO (websocket) ── room.js   seats, host, votes, reveal (pure)
                     shared/: protocol.js, decks.js, avatar.js, constants.js
```

- **The server owns every room.** Clients send intents (vote, reveal, …); the
  server checks them and sends each player **their own view** of the room
  (`room.view(playerId)`): another player's card never reaches a browser
  before the reveal, so it can't be read from dev tools.
- **Event-driven, not a tick loop.** A planning-poker room changes a few times
  a minute; the server sends the whole (small, under 3 KB) room state on each
  change. No snapshots, deltas or prediction (unlike Nightfall Keep).
  Emotes are relayed without being stored.
- **Rooms live in memory**, so the server runs on exactly one instance. A
  deploy restarts it and rooms are lost; clients fall back to the title (a
  graceful drain like Nightfall Keep's can come in M6 if it matters).
- **Rejoin:** joining hands the client a token (sessionStorage, per tab). A
  reload or a dropped socket sends it back and takes the same seat and vote,
  for 120 s.
- **Avatars are data:** a small object (body, hair, outfit ids + colour
  indexes) every client rebuilds the same way from the imported parts.
- **Pure where possible:** room.js, lobby.js, decks.js, avatar.js, seats.js
  and format.js have no I/O and are unit-tested; the server and the socket
  flow are tested with real sockets on a free port.

## Rendering

- Three.js 0.187, one scene: the environment (render/scenes.js), the table,
  12 seats, seen in first person from your seat (render/tableView.js).
- Avatars: one .glb per body holds the skeleton and every part (head cut
  from the full body, hairstyles, outfit pieces), each part keeping its own
  bind matrices on the shared bones. An avatar is a SkeletonUtils clone
  showing its parts, skin and hair tinted, the outfit's colour picture
  swapped in; an AnimationMixer per avatar plays the seated idle. Clips keep
  rotations only (plus the pelvis), so the library's mannequin doesn't
  stretch our bodies. About 9 draw calls an avatar.
- Cards are planes with canvas textures (one back, one face per label).
- `?lite` drops antialiasing and the pixel ratio for slow machines.

## Hosting and CI/CD (same as Nightfall Keep)

- `infra/main.bicep`: Static Web App (Free) for the client, Linux App Service
  (B1, Node 22, WebSockets, Always On) for the server, Application Insights.
- `.github/workflows/cd.yml` on every push to `main`: checks (lint, tests,
  build, Bicep) → infra → server + client → smoke test. Deploy jobs skip until
  the `AZURE_RESOURCE_GROUP` variable and `AZURE_CREDENTIALS` secret exist.
- Details in docs/deployment.md.

## Risks

- **Fantasy-only outfits** for an office scene: colours and the plainer
  outfits carry it; a modern outfit can be modelled later.
- **Download size:** the raw packs are 800 MB; the importer brings what the
  game uses to about 10 MB (normal and roughness maps dropped, pictures WebP,
  meshes quantized); the test budget is 12 MB. The woods (nature.glb, 3.3 MB)
  are the biggest piece.
- **Free tiers are small** (2 bodies, 5 hairstyles, 2 outfits): enough to
  build and test the whole system; the paid packs drop in.
- **One server instance:** fine for team meetings (each room is a few
  messages a minute); a restart loses open rooms.
