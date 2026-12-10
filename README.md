# Avatar Planning Poker

Planning poker in 3D, through your own eyes: build your avatar, take a seat
round the table in a tavern or out in the woods, play your card face down,
and turn them all over together.

## Run it locally

```bash
npm install                       # lint tooling
cd server && npm install && npm run dev     # http://localhost:5200
cd client && npm install && npm run dev     # http://localhost:3200
```

Open http://localhost:3200 in two or more tabs: create a room in one, join
with the code (or the invite link) in the others.

`npm test` and `npm run lint` from the root run everything.
`http://localhost:3200/?gallery` shows every imported model.

The models in `client/public/models/` are committed. To rebuild them, put
the packs in `art/raw/` (docs/assets.md) and run `npm run import-assets`
in `client/`.

See `docs/` for the plan, the roadmap, the rules, the assets and deployment.
