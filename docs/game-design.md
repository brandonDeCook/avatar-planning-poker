# Game design: the rules

Planning poker with avatars: everyone builds a character, sits at a table in
a tavern or out in the woods, and estimates stories by playing cards face
down, then turning them over together. You see it through your own eyes.

## User decisions

- 2026-12-10: avatars from the Quaternius Universal packs (bodies, hair,
  outfits, animations on one rig); scenes: meeting room, campfire, tavern;
  **seated round a table** (no walking): pick a card from a 2D hand, your
  avatar lays it face down, the reveal turns them all over, the camera orbits
  the table.
- 2026-12-10: same stack and hosting as Nightfall Keep: Three.js + Vite client
  on an Azure Static Web App, Node + Express + Socket.IO server on an Azure
  App Service (Web App), Bicep, GitHub Actions.
- 2026-12-10 (after M0): **first person**: you sit in your chair and look
  round from there (drag to look, scroll to zoom, double-click to look back
  at the table). Scenes are the **tavern** (default) and **outdoors** (a
  clearing in the woods after sunset, with a campfire); the meeting room is
  dropped. The user downloaded the free tiers.
- 2026-12-10 (M2): **the card is held, then laid**: once you vote, your
  avatar holds the card up in its right hand, its back to the table; at the
  reveal each player in turn reaches out and lays it face up in front of
  them. You see your own hand holding yours and putting it down. Phones keep
  their shadows. Outdoors is **later, after sunset** (darker, moonlit,
  candles on the table) in **thick woods**; the tavern **15 % darker**.

## Seeing the table

- You see through your own avatar's eyes; your head is hidden, your body
  and hands are below you. Watchers stand in a back corner. A **3rd
  person** view (camera up behind your chair) is a debug tool only: its
  button shows in the room's menu with `?debug` (the user's call,
  2026-12-10). Your card stays flat once laid in either view.
- Seats fill **opposite first** (front, back, right, left, then the gaps:
  `SEAT_ORDER` in client/src/render/seats.js), so a small team faces each
  other instead of sitting elbow to elbow.
- Voting puts the card **in your avatar's right hand**, its back to everyone
  else (client/src/render/cards.js), **palm facing its holder** (the user's
  call: "facing inwards", like holding a phone; the fingers left as they
  are, the card simply placed in the hand). The card goes **only where the
  hand is**: it lies along the palm toward the fingers, leaning like "/"
  (`HELD_ROLL`), with its centre lifted 0.045 units toward the fingers
  (`HELD_LIFT`) to clear the wrist, never turned to the camera, so looking round doesn't
  move yours. Every held card is the **same real-card size**, yours and
  everyone else's (`HELD_SCALE`).
  You see your own right hand holding yours in the lower right of your
  view, and at the reveal you reach out and put it
  down, a little slower than everyone else's (0.45 s reach, 0.8 s down).
- At the reveal each player in turn (0.16 s apart, from seat 0) **reaches out
  and lays the card face up** in front of them (0.45 s, an arc from hand to
  table); then it **stands up and turns to face you**, bigger the further
  away it is (up to 1.5×), so you can read it from across the table. Your
  own stays flat in front of you.
- Heads turn to whoever just did something (picked up or put back a card,
  sent an emote) for 2.5 s; otherwise everyone glances at someone, or the
  table, every 2.5–7 s.
- Name tags over everyone else; emote bubbles over their heads, and they act
  the emote out (posed by hand on the bones, client/src/render/gestures.js)
  and talk while the bubble's up.
- Phones and small tablets draw cheaper (`?lite`; `?full` overrides): no
  antialiasing, pixel ratio up to 1.5, a 1024 shadow map. Only things near
  the table cast shadows, everywhere.

## Getting in

- A **loading screen** (index.html, filled by game.js from the model
  downloads' progress) shows until the 3D models are in.
- Then one step at a time (the user's call, 2026-12-10): **join a table**
  (by code, or to watch) or **host a new one** (deck and location); then
  **your character** (name and look, remembered in this browser for next
  time); then **Take a seat** loads you in. If the server turns you away (no
  such room, full), you're back at the first step with why. A `?room=` link
  fills the code in.

## A room

- Anyone creates a room and gets a 5-character code (no 0/O/1/I/L) and an
  invite link (`?room=CODE`). The creator is the **host** (👑).
- **12 seats** (`MAX_SEATS`) for voters, plus up to **12 spectators**
  (`MAX_SPECTATORS`) who watch without voting. If the seats are full, a
  newcomer watches. Anyone can switch between watching and sitting.
- When the host leaves, the person who's been in longest (and is connected)
  hosts. A dropped connection keeps its seat and vote for **120 s**
  (`REJOIN_SECONDS`); a reload takes it back. An empty room closes after
  **15 min** (`EMPTY_ROOM_SECONDS`).
- The host picks the **deck** and the **scene**. A new deck starts the round
  again.

## A round

1. Anyone can name the story (up to 120 characters). It's a **sheet of paper
   in the middle of the table** (the user's call, 2026-12-10;
   client/src/render/storyPaper.js), turned to read from your chair; tap it
   to pick it up and read it (and write on it), tap anywhere off it to put
   it down (or Enter, or Escape). A new story makes it glow for a moment.
2. Each seated player picks a card. Others see **that** you voted (a face-down
   card in front of you, ✔ in the list), never **what**, until the reveal. You
   can change or take back your card until the countdown begins.
3. **Only the host** reveals (the user's call, 2026-12-10), once at least one
   card is down; everyone else sees "… · Ada reveals". The cards turn over
   one after another round the table after a **3-second countdown**. Votes
   lock as soon as the countdown starts, and other players' values and the
   result stay private until the server's deadline. **Cancel reveal** (the
   host's too) clears the votes and starts a new round; changing the deck
   cancels it too.
4. The result: how many of each card, the average and median of the numeric
   cards, the spread, and the card nearest the average (ties go up: between 3
   and 5 suggests 5). Everyone on the same card is **consensus** (M4
   celebrates it). `?` and ☕ are counted, never averaged.
5. **New round** clears the cards (optionally naming the next story).

Anyone at the table can reveal and start a new round: teams trust each
other, and a host who's away shouldn't stall the meeting.

## Decks

| Deck | Cards |
|------|-------|
| Fibonacci (default) | 0 1 2 3 5 8 13 21 ? ☕ |
| Modified Fibonacci | 0 ½ 1 2 3 5 8 13 20 40 100 ? ☕ |
| T-shirt sizes | XS S M L XL XXL ? ☕ |
| Powers of 2 | 0 1 2 4 8 16 32 64 ? ☕ |

## Reactions

Anyone can send an emote (👋 👍 🤔 😂 🤦 🎉): a bubble over their head for 2.6 s,
and their avatar acts it out. Emotes are passed on, never stored, and
rate-limited (2 a second).

- Agreement produces a 4-second confetti burst (up from the middle of the
  table, fluttering down over it, in view from every seat) when at least two connected,
  seated players have all voted for the same estimate (not `?` or coffee).
  Returning to an already revealed round does not replay the celebration.
- A gap of **3 or more deck positions** highlights one low and one high
  voter in gold, with a **Talk it through** prompt. This includes T-shirt
  sizes; special cards, spectators and disconnected players are excluded.
  Seat order breaks ties. Highlights clear on the next round.
- **Paper ball** opens a target picker for another connected, seated player
  still thinking. A seated player can toss one every **2 seconds**, before
  the countdown only. The thrower winds up and throws (the `throw`
  gesture); the crumpled ball (12 cm) arcs across in 1.2 s, bounces off the
  target's chest, drops onto the table in front of them and lies there a
  moment. It never changes votes or scores. A brief text notice also identifies the throw.
- Card draws, countdown, reveal, agreement, paper balls and emotes use the
  supplied sound assets. **Mute / Unmute** stops sound immediately and is
  remembered in this browser. Audio starts only after user interaction.
- **Background sound** for each location (the user's picks, 2026-12-10;
  generated music tried first and dropped): the tavern's chatter
  (tavern_ambience.mp3) and a forest at night outdoors (TomMusic's "Forest
  Night"), a minute of each looping without a seam (`seamless` in audio.js).
  Low: about -36 dB, 12 dB under a card being played (the user: 10 % louder
  than the music was; `AMBIENCE` gains). It fades in when you sit down,
  crossfades when the host changes the location, stops at the title, and
  Mute silences it.
- Confetti uses one instanced draw call (120 pieces, 60 in lite mode), and
  paper balls are capped at 12 visible objects. These new effects respect
  the system's reduced-motion preference; broader motion polish is M5.

## Avatars

Body (man or woman), skin tone (6), hairstyle (bald, buzzed, pixie, parted,
long, buns), hair colour (10), beard. Clothes from the full outfit kit (the
user bought it, 2026-12-10), **mix and match**: a top (villager, ranger,
knight armour, knight tunic, noble, wizard), trousers and boots (any of the
five styles), each in its own colour (3 per style); headwear (hood, helmet,
horned helmet, crown), shoulders (ranger, knight, spiked, noble, lion) and
neck (scarf, gorget) in the gear's colour. **Outfit** dresses you in one
style head to toe at a tap. A hood hides the hair, a helmet the beard too.
Avatars saved before the kit keep their outfit, colour and hood. Shown on a
turntable on the title screen as you pick; saved in the browser and sent on
joining. There's no changing it in the room (the user's call, 2026-12-10:
the Look button went): leave and come back in to change it.

The character editor groups controls into Appearance, Clothes and Accessories
tabs beside a persistent preview, on its own step after joining or hosting;
on small screens Back and Take a seat stay pinned to the bottom. Colour choices have a selected marker, and tabs support arrow
keys, Home and End.
