# Testing

Mandatory for every change (humans and AI agents).

## Definition of done

1. `npm test` passes (root: shared, server, client) and `npm run lint` passes.
2. New logic has unit tests; a bug fix starts with a failing test.
3. `docs/game-design.md` matches the code: when a rule or a number in
   `shared/` changes, the doc changes in the same commit.
4. UI changes are checked in a browser at desktop and phone width.

Never loosen a test, delete a failing one or add `.skip` to make CI green.

## Where tests go

- `shared/test/`: decks and summaries, avatar and name cleaning.
- `server/test/room.test.js`, `lobby.test.js`: the rules, pure, with a fake
  clock (`now` in ms is passed in).
- `server/test/server.test.js`: real sockets on a free port: create, join,
  vote, reveal, rejoin, errors, emotes. Every message is queued from the
  moment a socket opens (`watch`), so a broadcast that arrives before the
  test asks for it isn't lost.
- `client/test/`: pure client modules (seat layout, HUD text, invite link),
  and `models.test.js`: the imported models against the code (every file
  on disk, every part any avatar can ask for, every clip, every scene piece,
  the download budget). Rendering is checked by eye: `?gallery` shows every
  model.

## Running it

- `npm run dev` in `server/` (5200) and `client/` (3200); open several tabs
  (each tab is a separate player; a reload keeps your seat).
- `?server=<url>` points the client at another server; `?lite` draws cheaper.
- `npm run smoke -- <server> <client>` (client/) against any running pair.
- `npm run smoke:browser -- <client url>` (client/): headless Chrome plays
  two players through a round (one card typed, one clicked) and two monster
  fights in different rooms, failing on any page error or a runaway frame
  loop. CI runs it on the build against a server on the runner.
- Headless Chrome only draws the tab that's in front: when screenshotting
  several players, bring the one you're watching to the front first.
