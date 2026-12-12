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

## M1 First person, real avatars, the two scenes (done, pushed)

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

## M2 Avatar builder, held cards (built, awaiting sign-off)

- **Look** in the room's menu (removed in M4, the user's call): the title's picker (ui/lookPicker.js) and
  your name over the table; Done sends it.
- The full outfit kit (bought by the user): mix-and-match top, trousers and
  boots from five styles, each in 3 colours, plus headwear, shoulders and
  neck gear; an Outfit preset (protocol 3; old saved avatars carry over).
- The user's call: the avatar holds its card up once it votes, and lays it
  face up at the reveal, one after another round the table; yours is held
  in your own visible hand and put down with a slower reach (render/cards.js).
- Heads turn to whoever acted last, and glance about otherwise.
- Emotes acted out: the free animation library has no wave or cheer, so
  they're posed by hand on the bones (render/gestures.js; `?gallery` plays
  each).
- **Check:** build a few avatars; they look the same in every client.

## M3 Rooms polish (built with M2, awaiting sign-off)

- Sparks off the hearth and the campfire, flames on the candles, fireflies
  in the woods (render/effects.js).
- 12 players: only things near the table cast shadows (600 → about 435 draw
  calls on desktop); phones draw cheaper on their own (`?full` overrides)
  and keep their shadows (about 390 calls).
- The user's calls: outdoors after sunset with candles on the table, thick
  woods (170 trees, 220 plants, instanced in 8 wedges: about 790k triangles
  on a phone with 12 players), the tavern 15 % darker.
- **Check:** the host switches scenes mid-session; phone frame rate.

## M4 Reactions and feel (done, pushed)

- The reveal: a short countdown, the flip, consensus confetti; a big gap
  between the lowest and highest cards highlights those two players to talk.
- Throw things at someone who's taking too long (paper balls), purely for fun.
- Sounds: cards, reveal, emotes; a mute toggle.
- Protocol 4: server-controlled three-second countdown, private votes until
  the deadline, cancellation on reset/deck change, reconnect support.
- A three-position deck gap selects low/high discussion participants;
  complete agreement celebrates with bounded instanced confetti.
- Paper-ball target picker, two-second server cooldown, no gameplay impact.
- 12 imported user-supplied WAVs (under 2 MB); persistent mute and audio
  unlocked by a user gesture. Source mapping: `client/scripts/import-sounds.ps1`.
- The user's calls (2026-12-10): only the host reveals (and cancels); the
  story is a paper in the middle of the table, tapped to read; quiet
  background sound per location (tavern chatter, forest at night; generated
  music tried and dropped); no Look button in the room; a loading screen; joining or
  hosting first, then your character, then into the room; the look
  remembered in the browser.
- Finished: confetti bursts over the table (it had started above the view);
  a bigger, slower paper ball thrown with a wind-up that lands on the table.
  A real-phone check is still to do (M5).
- Deployed to Azure 2026-12-10: every push to main deploys.

## M4.5 The host-run round (protocol 5, uncommitted)

The user's flow (2026-12-10), docs/game-design.md "A round":
- At most 10 people in a room (seated or watching); 10 places round the
  table, four a side and one at each end.
- The host starts each round by writing the story on the paper; a gold
  sparkle burst and chime as it goes up, and the sparkles stay for anyone
  who hasn't read it ("A new story! Tap the paper to read it").
- Picking a card makes you ready: a green ✔ in the list, ✅ on your tag.
- The host reveals; the cards go down face up (and stand to face you), and
  the votes are in the HUD too.
- The host picks the team's estimate (or votes again, or skips); it goes in
  the room's Stories list (Copy as text) and the next round waits for its
  story.

## M4.6 Animations (uncommitted)

- The user's Mixamo clips on our skeleton (scripts/retarget.js): a seated
  idle, fidgets (shifting, a drink with a mug), and emotes acted out by
  clips (wave, thumbs up, head shake, victory); the table claps on
  agreement. The gallery's **Act out** plays any of them.
- Invite links to another room open that room (not the seat saved in the tab).
- Livelier scenes: the tavern's waitress and night sky; outdoors, moths and birds.

## M4.7 Monster fights (protocol 6, uncommitted)

- An orc at the tavern's door, a bone dragon over the clearing: the table votes,
  then fights it as a JRPG boss with an active time battle and random roles
  (docs/game-design.md, Monsters). Random, or summoned by the host.
- The table is put away and the camera takes a battle view; the party's
  moves are Mixamo clips (sword stance, slashes, spells, a drink, a taunt).
- The monsters are the user's packs (an orc warrior, a bone dragon), cut
  down to about 1 MB between them; the orc's own clips are Mixamo's, moved
  onto its rig (axe swings, a battle cry, an orc walk).
- Fixed 2026-12-11 (the user: a second fight after leaving a room got
  slow): the fight menu's frame loop doubled with every message that
  faded, and loops nobody could stop piled up (80,000 frames asked for a
  second by the third fight); and every avatar rebuilt or monster gone
  left its skeleton's texture on the GPU (now freed:
  models.js releaseSkeletons).

## M5 Polish

- Round history: done in M4.5 (Stories, Copy as text); CSV if wanted.
- Accessibility (done 2026-12-11, uncommitted): type a card's value to play
  it (ui/cardKeys.js: "1" "3" for 13, "xs", "?", "c" for the break, "h" for
  ½), Backspace takes it back, arrows move along the hand; the fight already
  has number keys. Contrast checked on every screen (the fight panel's white
  on blue is 6.7:1 or better). Reduced motion: the fight camera cuts instead
  of swinging and the screen doesn't shake (the paper and emotes already did).
- Performance budget: ≤ 150 draw calls with 10 avatars (done 2026-12-11,
  uncommitted; render/mergeStatic.js): a room's still pieces merged by
  material, the nature scatter one BatchedMesh per material, an avatar's
  look-alike pieces joined and its shadow one shape on the shadow camera's
  layer. Ten mixed avatars: tavern 350 → 147 (150 in a ten-hero fight),
  outside 286 → 122. fps on a real mid-range phone is still to check by hand.
- A browser smoke test in CI (done 2026-12-11, uncommitted;
  client/scripts/browser-smoke.js): two players play a round and two fights in
  different rooms against a server on the runner; it fails on page errors or
  a runaway frame loop (checked: it catches the 2026-12-11 fight leak).

## M5.1 After polish (2026-12-11, uncommitted)

- The dragon 20 % bigger again (9.36 m). Laid cards stay flat on the table,
  all the same size (no standing up and growing).
- Fight music (six looping tracks, one a fight) and JRPG menu tones.
- Cure and Cura tested through the rules, the server and the browser
  (they worked; a heal now says what it did, and a refused command no
  longer leaves the menu stuck).
- The dragon's Frost Breath (one move in eight): hurts everyone and chills
  them, gauges at half speed for 20 s. Protocol 7.
- ⚡ Party Attack (after Omori): Energy fills as the monster hits the
  party; full, everyone strikes at once for 3× their Attack (since
  2026-12-12 one energy blast gathered from everyone, see M5.3).
- No emote spam: wait for your avatar to finish the last one.

## M5.2 Turn order (2026-12-12)

- Turns start in the order chosen; heroes act together, the monster waits
  for their turns to play out and they for its blow to land (shared/battle.js
  STAGE). Numbers, health and the result show once each turn lands
  (`shownBattle`). Protocol 8.

## M5.3 Energy blast, enraged pace, one Potion (2026-12-12)

- The Party Attack is one energy blast: everyone standing raises their
  hands and sends motes of their role's colour into an orb above the
  party, which grows as they arrive and flies at the monster. It lands
  2.2 s in, however many join (it used to grow with the party).
- Enraged, the monster moves 1.2× as fast (its clips and its turns).
- One Potion a fight (was two).
- The battle view plays turns by the real clock (frames are capped at 0.1 s,
  so a slow device fell behind the window's numbers).

## M6 Deploy

- Azure setup (docs/deployment.md): the user runs the `az` commands.
- Live check with the team; then v1.0.
