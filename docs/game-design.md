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
  clearing in the woods at sunset, with a campfire); the meeting room is
  dropped. The user downloaded the free tiers.

## Seeing the table

- You see through your own avatar's eyes; your head is hidden, your body
  and hands are below you. Watchers stand in a back corner.
- Seats fill **opposite first** (front, back, right, left, then the gaps:
  `SEAT_ORDER` in client/src/render/seats.js), so a small team faces each
  other instead of sitting elbow to elbow.
- At the reveal each card turns over, then **stands up and turns to face
  you**, bigger the further away it is (up to 1.5×), so you can read it
  from across the table. Your own card stays flat in front of you.
- Name tags over everyone else; emote bubbles over their heads, and they
  talk while the bubble's up.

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

1. Anyone can name the story (up to 120 characters).
2. Each seated player picks a card. Others see **that** you voted (a face-down
   card in front of you, ✔ in the list), never **what**, until the reveal. You
   can change or take back your card until then.
3. **Anyone** can reveal once at least one card is down. The cards turn over
   one after another round the table. Votes are locked.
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
and from M4 their avatar acts it out. Emotes are passed on, never stored, and
rate-limited (2 a second).

## Avatars

Body (man or woman), skin tone (6), hairstyle (bald, buzzed, pixie, parted,
long, buns), hair colour (10), beard, outfit (villager or ranger) and its
colour (2 each in the free packs), hood. Shown on a turntable on the title
screen as you pick; saved in the browser and sent on joining. A hood hides
the hair under it. Changing it mid-session comes with the builder (M2).
