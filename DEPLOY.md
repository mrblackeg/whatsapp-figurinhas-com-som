# Deployment: Vercel for the UI, a small process for the bot

The project has two sides and they deploy separately.

| Side | What it is | Where it runs |
| --- | --- | --- |
| `web/` | The Arabic pages (link page, inbox) as static files plus serverless functions that proxy to the bot | Vercel |
| the bot | WhatsApp socket, session state, ffmpeg conversion, the two HTTP servers | Any long-running host: Docker, PM2 on a VPS, a Raspberry Pi |

The pages are not duplicated: `npm run build:web` writes `web/public/index.html` and `web/public/inbox.html` from the
bot's own templates (`src/qr-page.ts`, `src/inbox-page.ts`), injecting `window.__API` so the same page calls the bot
directly when it is served by the bot and calls the proxy when it is served by Vercel.

## What runs on Vercel, and what cannot

Works on Vercel:

- The two pages, as static files. Fast, free, no cold start worth mentioning.
- The proxy functions: `GET /api/link/estado`, `POST /api/link/parear`, `POST /api/link/parear/reenviar`,
  `POST /api/link/modo`, `GET /api/inbox/estado`, `POST /api/inbox/figurinha`, `POST /api/inbox/arquivo`.
  They hold `BOT_API_TOKEN` server-side, so the browser never sees it.

Does not work on Vercel, and why:

- **The WhatsApp socket.** Baileys keeps one long-lived WebSocket to WhatsApp and answers on it for the life of the
  session. A serverless function exists for one request, then is frozen or killed; there is no process that stays
  alive to receive messages. Every cold start would reconnect, which WhatsApp treats as a suspicious client and
  eventually drops.
- **The session (AUTH_DIR).** Linking writes `creds.json` and key files on every `creds.update`. Vercel's filesystem
  is read-only except `/tmp`, and `/tmp` belongs to one instance and disappears, so a linked session would be lost and
  the bot would ask to be linked again constantly. Keeping it in object storage does not help while the socket itself
  cannot live there.
- **ffmpeg in the message path.** ffmpeg can run inside a function, but the conversion happens because a WhatsApp
  message arrived, and no message arrives without the socket. As a plain "convert this upload" endpoint it would work,
  with two limits: Vercel caps a function request body at 4.5 MB (the bot accepts 16 MB) and a function runs for at
  most 60 s on Hobby (300 s on Pro).
- **The local inbox's big uploads.** Same 4.5 MB cap when the upload goes through the proxy. Up to ~4 MB it works.

So: Vercel serves the product the user sees; the bot process does the work.

## Environment variables on Vercel

Set these in the dashboard (Project → Settings → Environment Variables) for Production, Preview and Development.

| Name | Example | Purpose |
| --- | --- | --- |
| `BOT_BASE_URL` | `https://bot.example.com` | Public HTTPS origin of the bot's link page server (QR + pairing code) |
| `BOT_INBOX_URL` | `https://inbox.example.com` | Public HTTPS origin of the bot's inbox server (send stickers) |
| `BOT_API_TOKEN` | `long random string` | Same value as the bot's `BOT_API_TOKEN`; the proxy sends it as a bearer token |

`GET /api/health` reports whether the three are set, without printing them.

If both bot servers sit behind one reverse proxy, the two URLs can share a host with different path prefixes, as long
as the paths `/estado`, `/parear`, `/parear/reenviar`, `/modo` (link) and `/estado`, `/figurinha`, `/arquivo` (inbox)
reach the right server.

## Environment variables on the bot process

| Name | Default | Purpose |
| --- | --- | --- |
| `AUTH_DIR` | `./sessao` | WhatsApp session. **Persistent volume.** Losing it means linking again. |
| `DATA_DIR` | `./dados` | Pending queue, error log, group settings, sound memory. **Persistent volume.** |
| `PAGE_HOST` | `127.0.0.1` | Bind address. Set `0.0.0.0` to let the Vercel proxy reach the pages. |
| `BOT_API_TOKEN` | empty | Bearer token required on the API when `PAGE_HOST` is not loopback. Required for Vercel. |
| `QR_PORT` | `3999` | Port of the link page server |
| `LOCAL_INBOX_PORT` | `3998` | Port of the inbox server |
| `LOCAL_INBOX` | `false` | Turn the inbox server on |
| `LOCAL_INBOX_TO` | empty | Number that receives stickers sent from the inbox page |
| `PAIRING_NUMBER` | empty | Number to link with a code instead of a QR, at boot |
| `ALLOWED_NUMBERS` | empty | Who may use the bot. Empty = anyone who messages it |
| `ADMIN_NUMBERS` | empty | Who may run `!atualizar` |
| `NEW_GROUPS` | `ativos` | Whether new groups start answering or silenced |
| `PRIVATE_CHATS` | `true` | Answer private chats |
| `OWNER_IN_SILENCED_GROUPS` | `false` | Keep serving the owner in silenced groups |
| `STICKER_PACK_NAME` | | Pack name shown when the sticker is tapped |
| `STICKER_PUBLISHER` | empty | Optional publisher name |
| `MAX_PENDING` | `20` | Queue size (converting + waiting) |
| `MAX_PARALLEL` | auto | How many stickers convert at once |
| `MAX_MESSAGE_AGE_MINUTES` | `180` | Answer requests from up to this long ago after a restart |
| `MAX_MESSAGES_PER_MINUTE` | `60` | Sending rate limit; going over is what gets numbers blocked |
| `FLOOD_PAUSE_MINUTES` | `10` | Cool-down for someone flooding the bot |
| `FFMPEG_PATH` / `FFPROBE_PATH` | empty | Only when the binaries are not on `PATH` |
| `AUTO_UPDATE` | `false` | Self-update from GitHub releases. Keep `false` on this fork. |
| `DEBUG` | `false` | Per-message timing, no content |
| `LOG_LEVEL` | `silent` | Baileys internal logs |

## Persistent paths

Two directories must survive restarts, redeploys and image updates:

- `AUTH_DIR` (default `./sessao`, in Docker `/data/sessao`): the WhatsApp session. Back it up privately; it is the
  same as being logged in.
- `DATA_DIR` (default `./dados`, in Docker `/data/dados`): the pending queue, the error log, group settings and the
  sound memory. Losing it loses pending requests and per-group settings.

Both are under `/data` in the image, declared as a `VOLUME`. With PM2 they are `/var/lib/figurinhas/sessao` and
`/var/lib/figurinhas/dados`; create them once with `sudo mkdir -p /var/lib/figurinhas/{sessao,dados}`.

## Deploy the bot

Docker:

```bash
cp .env.example .env    # set BOT_API_TOKEN, PAGE_HOST=0.0.0.0, LOCAL_INBOX=true
docker compose up -d
docker compose logs -f
```

PM2:

```bash
npm ci && npm run build:web
sudo mkdir -p /var/lib/figurinhas/{sessao,dados}
pm2 start ecosystem.config.cjs && pm2 save && pm2 startup
```

Either way the two ports must not be published to the internet directly. Put HTTPS in front (Caddy, nginx, Cloudflare
Tunnel) and keep `BOT_API_TOKEN` set: the token is what stops strangers from reading the QR or requesting pairing codes.

## Deploy the web app to Vercel

One command, once the three env vars exist on the project:

```bash
cd web && npx vercel deploy --prod --yes --token "$VERCEL_TOKEN"
```

First time on a new project, link it and add the variables (or set them in the dashboard, which is the same thing):

```bash
cd web
npx vercel link --yes --token "$VERCEL_TOKEN"          # creates or attaches the project
npx vercel env add BOT_BASE_URL production --token "$VERCEL_TOKEN"
npx vercel env add BOT_INBOX_URL production --token "$VERCEL_TOKEN"
npx vercel env add BOT_API_TOKEN production --token "$VERCEL_TOKEN"
npx vercel deploy --prod --yes --token "$VERCEL_TOKEN"
```

Then **turn on protection** for the project (Settings → Deployment Protection → Vercel Authentication, or Password
Protection). Without it the deployment is public: anyone with the URL would reach the proxy, and through it the bot's
QR and pairing endpoints. The token protects the bot from the internet, not the app from strangers.

## Local check of the split before deploying

```bash
# bot, in remote mode
PAGE_HOST=0.0.0.0 BOT_API_TOKEN=dev-secret LOCAL_INBOX=true npm start

# the Vercel app, same code Vercel runs
cd web && BOT_BASE_URL=http://127.0.0.1:3999 BOT_INBOX_URL=http://127.0.0.1:3998 \
  BOT_API_TOKEN=dev-secret node dev-server.mjs
# open http://127.0.0.1:4000
```
