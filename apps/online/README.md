# Match server of the online games

A Cloudflare Worker with two kinds of Durable Object, made for the free plan:

- **Lobby** pairs two phones that asked for a quick match.
- **Room** is one match. It keeps the seed and the list of actions, plays every action through the same
  referee as the phones (`games/okcu/src/sim/arena.ts`), and refuses what the referee refuses. A phone can
  never send a result, only an action.

No account, no chat text, no address stored. A player is a random session key plus a name chosen from two
fixed word lists. A room is deleted when its match is over.

| Path | |
|---|---|
| `GET /v1/okcu/ok` | is the server there, and which rules it plays |
| `WS /v1/okcu/quick` | wait for a rival |
| `POST /v1/okcu/room` | open a private room, answers its six-letter code |
| `WS /v1/okcu/room/<code>` | enter a room |

The messages are in `packages/core/src/net/protocol.ts`.

## Deploy (once)

1. Open a free account at cloudflare.com.
2. In this folder: `npm run deploy`. It opens the browser to sign in, then prints the address,
   `https://oyun-online.<name>.workers.dev`.
3. Write that address with `wss://` in front into `store/apps.json`, `apps.okcu.online`. The store builds
   (`tools/ipa.mjs`, `tools/aab.mjs`) put it into the app. Without it the game plays the computer only.
4. Check it: `node tests/live.mjs wss://oyun-online.<name>.workers.dev 4` plays four whole matches.

Old apps stay in the shops for a long time: when the rules change, raise `ARENA.version`; the server
turns a phone with other rules away and the phone offers the computer.

## Checks

`npm run typecheck`, `npm test` (the rooms with a pretend clock), and against a real one:
`npm run dev`, then `node tests/live.mjs ws://127.0.0.1:8787 4`.
