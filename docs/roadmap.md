# Roadmap

Built in chunks; each is checked by the user before it's committed and the
next starts.

## M0 Foundation and poker core (built; the user's feedback went into M1)

- Repo layout like Nightfall Keep: `client/` (Three.js 0.187 + Vite, port
  3200), `server/` (Node + Express + Socket.IO, port 5200), `shared/`.
- Rooms: create, join by code or link, spectators, host, rejoin after a drop
  or reload, empty rooms close (server/room.js, server/lobby.js).
- Rounds: vote, change, take back, reveal, result, new round, story, decks,
  scenes (host).
- The 3D table: 12 chairs, stand-in avatars in your colours, face-down cards
  that turn over one after another at the reveal, name tags, emote bubbles,
  orbit camera behind your own seat.
- HUD: room code + invite link, story, who's in, your hand, reveal / new
  round, result bars, emotes, host settings. Works on a phone.
- CI/CD and Bicep copied from Nightfall Keep (deploys skip until Azure is set up).
- **Check:** two or more browser tabs (`npm run dev` in server/ and client/),
  play a few rounds; `npm test`; `npm run lint`.

## M1 First person, real avatars, the two scenes (built, awaiting sign-off)

The user's answer to M0 (2026-12-10): first person; the packs downloaded
(free tiers); the scenes a tavern and outdoors. The first passes of the old
M2 (avatars) and M3 (scenes) came into this chunk: a first-person table
needs them.

- `npm run import-assets` (client): the packs in `art/raw/` → about 10 MB
  in `public/models/` (docs/assets.md, docs/PLAN.md); `manifest.json`.
- `?gallery`: an avatar with every choice and clip, every scene piece named.
- Real avatars at the table, seated and idling, talking while they emote.
- The title screen's avatar on a turntable: body, skin, hairstyle, hair
  colour, beard, outfit, outfit colour, hood.
- First person from your chair (drag, scroll, double-click); watchers in
  a corner; seats fill opposite first; revealed cards stand up to face you.
- The tavern (village + props kits: windows, a hearth, the bar, a
  chandelier) and outdoors (woods, rocks, undergrowth, a campfire, a cart).
- Tests: models.test.js (files, parts, clips, pieces, budget).
- **Check:** several tabs, both scenes, desktop and phone.

## M2 Avatar builder

- Change your look mid-session (from the room's menu), with a bigger
  preview; more choices when the paid packs come in.
- Avatars look at whoever acted last; the avatar lays its card on the table.
  The free animation library has no wave or cheer: emotes are posed by hand
  on the bones (or come from the Pro library).
- **Check:** build a few avatars; they look the same in every client.

## M3 Rooms polish

- A little more life: sparks from the fire, candles flickering on the table,
  fireflies outdoors.
- Phone frame rate with 12 avatars; thin the woods if it's slow.
- **Check:** the host switches scenes mid-session; phone frame rate.

## M4 Reactions and feel

- Emotes animate the avatar; card play animation (the avatar lays the card).
- The reveal: a short countdown, the flip, consensus confetti; a big gap
  between the lowest and highest cards highlights those two players to talk.
- Throw things at someone who's taking too long (paper balls), purely for fun.
- Sounds: cards, reveal, emotes; a mute toggle.

## M5 Polish

- Round history for the session (story, result, suggested card) and copy as
  text/CSV.
- Accessibility: keyboard play (number keys), readable contrast, reduced motion.
- Performance budget on a mid-range phone: ≤ 150 draw calls, ≥ 50 fps with 12
  avatars.
- A browser smoke test in CI (headless Chrome plays a round), like Nightfall Keep's.

## M6 Deploy

- Azure setup (docs/deployment.md): the user runs the `az` commands.
- Live check with the team; then v1.0.
