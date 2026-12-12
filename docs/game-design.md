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
- 2026-12-10 (after M4): **at most 10 people** in a room. **The host runs
  each round**: starts it by writing the story on the paper (only the host
  writes), a **magic effect** on the paper tells everyone to tap it and
  read; the team talks it over on their own call and picks cards, which
  makes them **ready** (a green check by their name); the host reveals,
  then **picks the estimate**, and the next story starts the same way.
  (Revealed cards were face down for a moment; the user then asked for them
  **face up** so people can see them.)
- 2026-12-10 (M4.6): **livelier scenes**. The tavern has a **waitress**
  and **stars** out of its windows; outdoors has **bugs** and **birds**
  flying over now and then (below).
- 2026-12-11 (M4.7): **monster fights**. Now and then a monster interrupts:
  a big **orc** bursts in at the tavern's door, a **dragon** circles over
  the clearing. The table **votes** to fight it; a fight is a JRPG boss
  battle with an **active time battle** like Final Fantasy VIII's (a gauge
  fills, then you pick a command), **roles dealt at random** (fighter,
  healer, mage, tank), the camera in a JRPG's battle view and the **table
  gone** to make room. The user's choices: it turns up **at random and the
  host can summon it**; a fight lasts **about 2–3 minutes**; a lost vote
  sends it away, losing the fight is **just funny** (everyone faints, then
  wakes up back at the table), winning is a **victory dance**. The monsters
  are the user's: an **orc warrior** with an axe and a **bone dragon**
  glowing cyan, cut down so they cost little to draw (the user: "reduce its
  performance impact"). Mixamo clips for the fight's moves and the orc's
  (the user: use Mixamo for new animations). Numbers below.

## The scenes

Scenery only: every screen runs its own, nothing goes through the server
(client/src/render/scenes.js, effects.js, waitress.js).

- **The tavern's waitress** waits at the bar, then takes a beer to someone
  at the table who hasn't got one, or clears a mug that's been there 70–150
  s (or whose drinker left) and takes it back to fill again; 5–14 s at the
  bar between rounds. She walks a ring well behind the chairs (0.82 m/s, the
  walk clip's stride), steps into the gap beside the chair, and reaches over
  (the library's PickUp_Table, left hand). One beer a seat.
- **Out of the tavern's windows**: a night sky with 2,400 twinkling stars
  (more of them low down, where the windows look), a moon low in the north,
  and a dark line of treetops. One ring of canvas silhouettes, not trees:
  a few draw calls in all.
- **Outdoors**: moths flutter round the table's two candles (3 each) and
  the campfire (9), and every 14–40 s a flock of 1–7 birds flies across
  overhead in a loose V, flapping and gliding, 16–22 m up (above the
  treetops): half over the clearing (look up), half 25–45 m off to one side,
  crossing the sky over the trees as you look across the table. Each kind is one instanced mesh (one draw call).

## Seeing the table

- You see through your own avatar's eyes; your head is hidden, your body
  and hands are below you. Watchers stand in a back corner. A **3rd
  person** view (camera up behind your chair) is a debug tool only: its
  button shows in the room's menu with `?debug` (the user's call,
  2026-12-10).
- **10 places** round the table: four down each long side and one at each
  end. Seats fill **opposite first** (front, back, the two ends, then the
  gaps: `SEAT_ORDER` in client/src/render/seats.js), so a small team faces
  each other instead of sitting elbow to elbow.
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
  table), where it **stays flat**, every card the same size (0.42 of the
  card picture, 13 × 19 cm; 2026-12-11, the user: standing up and growing
  to face you made them big and off the table). Who said what is in the
  HUD too (the result panel and the list of who's in).
- Heads turn to whoever just did something (picked up or put back a card,
  sent an emote) for 2.5 s; otherwise everyone glances at someone, or the
  table, every 2.5–7 s.
- Name tags over everyone else, with a ✅ once they're ready (picked a card);
  after a reveal with a wide spread, "Low: 3" or "High: 13" on the two to
  talk it through. Emote bubbles over their heads, and they act
  the emote out (below).
- **Sitting** (Mixamo animations, the user's download, 2026-12-10;
  client/src/render/avatarModel.js): everyone breathes and shifts in their
  chair (a seated idle), and every 14–32 s someone at rest fidgets: settles
  in the chair, or has a drink from a mug that appears in their right hand
  (not while holding a card; it's the same hand). Your own avatar doesn't
  fidget (it's your view).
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
- **At most 10 people** (`MAX_PEOPLE`, the user's call, 2026-12-10), seated
  or watching; the 11th is told the room is full. There's a seat for
  everyone (`MAX_SEATS` = 10), so anyone can switch between watching and
  sitting. A watcher (a product owner, a manager) can still host.
- When the host leaves, the person who's been in longest (and is connected)
  hosts. A dropped connection keeps its seat and vote for **120 s**
  (`REJOIN_SECONDS`); a reload takes it back. An invite link to a different
  room, opened in the same tab, goes to that room instead (the old seat
  expires on its own). An empty room closes after
  **15 min** (`EMPTY_ROOM_SECONDS`).
- The host picks the **deck** and the **scene**. A new deck clears the votes.

## A round

The host runs each round (the user's flow, 2026-12-10), and the rounds
repeat for as many stories as the team has.

1. **The host writes the story** (up to 120 characters) on a **sheet of
   paper in the middle of the table** (client/src/render/storyPaper.js),
   turned to read from your chair. Until then the round waits: the paper
   says so, the cards can't be played, and the host has a **Write the
   story** button. Only the host writes; tap the paper (or the button) to
   pick it up, **Start round** (or Enter, or tapping off it) puts it down
   with the story on it.
2. **Magic**: as the story goes up, a burst of gold sparkles swirls up off
   the paper with a music-box chime, and it glows gold. For everyone who
   hasn't opened it yet the sparkles keep coming and the HUD says **"A new
   story! Tap the paper to read it"**. Tapping it opens it to read (tap
   anywhere off it, Enter or Escape puts it down). The host can reword it
   later; a reworded story sparkles again.
3. The team **talks it over on their own call**, then each seated player
   picks a card, which makes them **ready**: a green ✔ by their name in
   the list and a ✅ on their name tag. Others see **that** you're ready
   (a card in your hand), never **what**, until the reveal. You can change or
   take back your card until the countdown begins.
4. **Only the host** reveals, once at least one card is down; everyone else
   sees "… · Ada reveals". After a **3-second countdown** the cards go down
   face up one after another round the table. Votes lock as soon as the
   countdown starts, and other players' values and the result stay private
   until the server's deadline. **Cancel reveal** (the host's) unlocks the
   votes as they were; changing the deck clears them.
5. The result, in the HUD: every vote by name, how many of each card, the
   average and median of the numeric cards, the spread, and the card
   nearest the average (ties go up: between 3 and 5 suggests 5). Everyone on
   the same card is **consensus** (confetti). `?` and ☕ are counted, never
   averaged.
6. **The host picks the team's estimate** from the deck's cards (the
   suggested one is highlighted), or **Vote again** (same story, votes
   cleared), or **Skip story**. The estimate goes into the room's **Stories**
   list (the last 50, `MAX_HISTORY`; **Copy** gives one story a line, a tab,
   its estimate, to paste into a tracker) and the next round waits for its
   story. The host can also skip a story while it's being voted on.

Only the host runs the round so it moves at the pace of the conversation;
if the host leaves, the person who's been in longest takes over.

## Decks

| Deck | Cards |
|------|-------|
| Fibonacci (default) | 0 1 2 3 5 8 13 21 ? ☕ |
| Modified Fibonacci | 0 ½ 1 2 3 5 8 13 20 40 100 ? ☕ |
| T-shirt sizes | XS S M L XL XXL ? ☕ |
| Powers of 2 | 0 1 2 4 8 16 32 64 ? ☕ |

## Reactions

Anyone can send an emote (👋 👍 😂 🤦 🎉; 🤔 dropped by the user, 2026-12-11): a bubble over their head for 2.6 s,
and their avatar acts it out. Emotes are passed on, never stored. No
spamming (the user, 2026-12-11): your emote buttons are off until your
avatar has finished acting the last one out (a wave or a laugh 2.6 s, the
clips 3.1–3.9 s), and the server refuses one sooner than 2.4 s after your
last (`EMOTE_GAP_MS`).

- Acted out by Mixamo clips (the user's download, 2026-12-10), blended in
  and back to sitting over 0.4 s: 👋 a wave (2.6 s), 👍 a thumbs up, 🤦 a
  disapproving head shake, 🎉 a seated victory, both arms up. 😂 has
  no clip: it's posed by hand on the bones (gestures.js), with
  the avatar talking while the bubble's up. A held card goes wherever the
  hand does while a clip plays.
- When everyone agrees, the whole table **applauds** (a seated clap), as
  the confetti goes up.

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
- Card draws, a new story (a music-box chime), countdown, reveal, agreement, paper balls and emotes use the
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

## Monsters

The rules are `shared/battle.js` (pure: the clock and the dice come in), the
timings `EVENT` in `shared/constants.js`; the server runs both (room.js),
ticking a room with a monster in it every 200 ms. The clients only draw it
(client/src/render/battleView.js, ui/battleHud.js).

**Turning up.** When the host settles an estimate, a monster turns up 12 %
of the time, never within 3 rounds of the last one; the host can also
summon it from the settings (any time but during a reveal's countdown). The
tavern gets the **Orc Brute**, outdoors the **Bone Dragon**. While it's
there, the round waits: no cards, story or settings.

**The vote.** 20 s: ⚔️ Fight! or Let it go. A majority of the votes cast
fights; a tie, or nobody voting, lets it go (it leaves, 5 s). Everyone
seated and connected fights; whoever turns up later watches.

**The fight.** 4 s for the party to take their places (the table is put
away, the camera swings round to a JRPG's battle view), then the gauges
run. Roles are dealt from fighter, healer, mage, tank, fighter, healer,
mage, tank, fighter, mage (the first one per hero, shuffled between them),
so a party of four has one of each.

| Role | HP | Gauge (s) | Commands |
|---|---|---|---|
| ⚔️ Fighter | 210 | 4.5 | Attack 62, Power Strike 145 (every 3rd turn), Defend, Potion |
| ✚ Healer | 170 | 4.8 | Attack 24, Cure 45 %, Cura 25 % to all standing (every 3rd turn), Raise 40 % (every 4th), Defend, Potion |
| 🔥 Mage | 160 | 5.2 | Attack 24, Fire 82, Thunder 175 (every 3rd turn), Defend, Potion |
| 🛡️ Tank | 300 | 5.6 | Attack 42, Provoke (its next 2 blows at one hero are at you), Shield Wall (its next blow does half, to everyone; every 4th turn), Defend, Potion |

Everyone also has **⚡ Party Attack** (a suggestion from Omori, 2026-12-11):
every blow the monster lands on the party adds one **Energy**; full (12
for a party of four, √(n/4) times that for n: 4 to 19), anyone whose
gauge is full can call it, and everyone standing raises their hands and
sends their energy, in their role's colour, into one orb above the party
that grows as each arrives, then flies at the monster: 3× their own
Attack (about 450 with four), spending it all, landing 2.2 s in. About
twice a fight. A heal says what it really did ("+72", or "already well").

Every gauge fills ±8 % at random. Defend halves the blows on you till your next turn; a tank takes
25 % less of every blow; a Potion heals half (one a fight). Damage rolls
±10 %; a physical blow is critical 12 % of the time (×1.5). Nobody's turn
is taken for them (the user, 2026-12-11): a full gauge waits until you
pick a command, even if you've left (the monster keeps swinging).

**Turn order** (the user, 2026-12-12: the monster's blow and a hero's
swing played at once, and victory showed before the last blow landed).
Turns start in the order they're chosen, a command clicked or the
monster's gauge filling (`STAGE`). Heroes' turns play together, as soon
as they're clicked; the monster waits for theirs to play out (everyone
back in place), and theirs wait for its blow to land and the party to
flinch (0.5 s). A Party Attack plays alone. A command waiting its turn
says so ("Fire: waiting your turn…"); if its target falls first, it's
dropped and you choose again. Each turn's numbers show, in the window and
over heads, when its blow, spell or heal lands (`lands`, from the clips:
a sword swing 1.35 s in, a fireball 1.55 s, the orc's axe 1.2 s), and
victory or defeat once the deciding turn has played out. Your gauge
starts again as your turn starts.

| Monster | Gauge (s, 4 heroes) | Moves (weight) | Wind-up |
|---|---|---|---|
| Orc Brute | 4.2 | Axe Chop 62 at one (5), Ground Stomp 30 at all (2) | Winds Up (1.4), then Crushing Blow 165 at one |
| Bone Dragon | 4.4 | Rending Claw 58 at one (5), Tail Slam 26 at all (2) | Takes a Deep Breath (1, so one move in eight), then **Frost Breath** 50 at all, and everyone it hits is **chilled** |

**Chilled** (the dragon's a frost bone dragon, the user, 2026-12-11): for
20 s your gauge fills at half speed (`SLOW`); a full one stays full, and a
second breath starts the 20 s again. A ❄ by your name, an icy gauge, and
an icy ring round your feet while it lasts.

A wind-up shows who it's aimed at, time for a Provoke or a Shield Wall.
Its hit points are the party's threat (fighter 1,700, mage 1,750, tank 300,
healer 250) times its toughness (the orc 1.15, for the Party Attack; the
dragon 0.85, its chill slowing the party more than that; then both 15 %
less, the user, 2026-12-11: the orc 0.98, the dragon 0.72), rounded to
10, so any party fights about as long. A bigger
party is more to swing at: the monster's gauge is √(4/n) times as long,
its blows at one hero √(n/4) times as hard, at everyone √(4/n) times, and
by party size ×0.5, 0.8, 0.8, 1, 1, 1, 1.05, 1.1, 1.1, 1.15. At half its
hit points it **enrages**: it roars, its gauge 20 % quicker, and it
moves 1.2× as fast (its clips, and its turns with them). The balance sim (40
fights per monster per party size, 1–10 heroes, playing sensibly) wins at
least 70 % of the time (93–100 %), the median fight 80–170 s (the orc
about 110–135 s, the dragon 88–107 s: a big party a little longer, the
monster waiting for their turns to play out).

**The end.** Everyone down: they faint, and 8 s later they wake up at the
table. The monster beaten: it falls, the party dances, 8 s. Then the round
carries on where it was.

**What you see.** The orc (2.8 m tall) walks in at the door and stops
inside it; the dragon (7.8 m nose to tail) circles over the clearing while
you vote, the camera looking up at it, then swoops down and lands across
the clearing to fight. In the fight the party stands in rows of up to five,
the monster across from them (heroes swing from 2.3 m off the orc's middle,
5.8 m off the dragon's; the dragon is 9.36 m long, 20 % bigger twice at the
user's asking): fighters and tanks run in and swing, mages throw fire
or call down lightning, healers' spells sparkle green, numbers pop up, and
the screen shakes on the big blows. At the bottom, a Final Fantasy-blue
party window (each hero's role, hit points and gauge) and your commands
(number keys pick them; Esc backs out of picking a target), with the
party's Energy over it. The menu ticks as you point at a command, chimes
as you pick one, goes lower going back, and buzzes at one that's resting
(Interface SFX Pack 1). If the server turns your command down (your Cure's
target fell first), the menu comes back rather than waiting for a gauge
that won't refill. Its sounds load the first time a monster turns up, and
so do its animations (Mixamo, docs/assets.md).

**Music** (the user's Battle Background Music Vol 1, 2026-12-11): while
the fight's on, one of its six tracks (never the same one twice running)
plays in place of the scene's background, looping, at about -32 LUFS (a
little over the tavern's, under the fanfares); it fades in over 0.8 s and
out under the victory or defeat fanfare. Only the next fight's track is
fetched, while the table votes (about 1.2 MB).
