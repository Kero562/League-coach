# 🎮 Discord Game & LoL Build Bot

A Discord bot built with **discord.js v14** and **TypeScript** featuring interactive games (Tic-Tac-Toe, Connect Four) and a League of Legends item build recommender powered by Riot's official APIs.

## Features

- **Challenge system** — `/ttt invite @user` with Accept/Decline buttons and 60s timeout
- **Visual board** — Emoji grid (⬜ ❌ ⭕) with row/column labels, rendered as an embed
- **Interactive buttons** — 3×3 grid of clickable buttons for moves
- **Slash command fallback** — `/ttt move A1` for keyboard-only players
- **Turn enforcement** — Wrong player gets an ephemeral "Not your turn" message
- **Win/draw detection** — Announces results and disables buttons on game end
- **Inactivity timeout** — Games auto-end after 2 minutes of inactivity
- **Concurrency safety** — Per-game locking prevents race conditions
- **One game per user** — Each user can only have one active game per server

## Architecture

```
src/
├── index.ts                  # Bot entry point, interaction router
├── deploy-commands.ts        # Slash command registration script
├── commands/
│   ├── invite.ts             # /ttt invite @user
│   ├── move.ts               # /ttt move <cell>
│   └── cancel.ts             # /ttt cancel
├── interactions/
│   ├── inviteButtons.ts      # Accept / Decline button handler
│   └── boardButtons.ts       # 3×3 grid cell button handler
├── game/
│   ├── types.ts              # Game model, Board, CellState, enums
│   ├── engine.ts             # Win detection, makeMove, game logic
│   ├── renderer.ts           # Embed builder, button builder, emoji grid
│   └── index.ts              # Barrel exports
├── storage/
│   ├── gameStore.ts          # In-memory game/invite store (swappable)
│   └── index.ts              # Barrel exports
└── utils/
    ├── endGame.ts            # Shared game cleanup
    └── inactivityTimeout.ts  # Periodic timeout checker
tests/
└── engine.test.ts            # Unit tests for win/draw/move logic
```

## Cell Scheme

The board uses a row-letter + column-number scheme:

```
     1    2    3
A   A1   A2   A3
B   B1   B2   B3
C   C1   C2   C3
```

Both buttons (labels on empty cells) and `/ttt move` use this scheme.

## Board Rendering

The board is rendered as an **embed** inside the game message:

```
⬛ 1️⃣ 2️⃣ 3️⃣
🇦 ⬜ ❌ ⬜
🇧 ⭕ ⬜ ⬜
🇨 ⬜ ⬜ ❌
```

Below the embed are **three action rows** with 3 buttons each. Empty cells show their cell name (e.g., "A1") and are clickable. Occupied cells show ❌ or ⭕ and are disabled. When the game ends, all buttons are disabled.

Every move **edits the original message** — no spam.

## Move Validation

1. The game must be active (not finished)
2. It must be the acting player's turn
3. The cell index (0–8) must be valid
4. The cell must be empty

If any check fails, the player gets an ephemeral error message. The engine returns a structured `MoveOutcome` that is either `{ ok: true, result }` or `{ ok: false, reason }`.

## Setup

### 1. Create a Discord Application

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications)
2. Click **New Application** → name it → **Create**
3. Go to **Bot** → click **Reset Token** → **copy the token**
4. Go to **General Information** → copy the **Application ID** (this is your `CLIENT_ID`)

### 2. Invite the Bot

Generate an invite URL:

```
https://discord.com/api/oauth2/authorize?client_id=YOUR_CLIENT_ID&permissions=0&scope=bot%20applications.commands
```

Replace `YOUR_CLIENT_ID` with your Application ID. Open the URL and add the bot to your server.

**Required permissions**: The bot only needs the default permissions that come with slash commands and message editing. No special permissions required.

### 3. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` and fill in your values:

```env
DISCORD_TOKEN=your-actual-token
CLIENT_ID=your-actual-client-id
RIOT_API_KEY=your-riot-dev-key   # Optional (required for /build)
```

### 4. Install Dependencies

```bash
npm install
```

### 5. Register Slash Commands

```bash
npm run deploy-commands
```

> **Note**: Global commands can take up to 1 hour to appear. For **instant testing**, edit `deploy-commands.ts` and replace `Routes.applicationCommands(clientId)` with `Routes.applicationGuildCommands(clientId, 'YOUR_GUILD_ID')`.

### 6. Start the Bot

```bash
npm run dev
```

You should see: `✅ Logged in as YourBot#1234`

## Commands

| Command | Description |
|---------|-------------|
| `/ttt invite @user` | Challenge someone to Tic-Tac-Toe |
| `/ttt move <cell>` | Place your symbol (A1–C3) |
| `/ttt cancel` | Cancel your active game |
| `/c4 invite @user` | Challenge someone to Connect Four |
| `/c4 drop <column>` | Drop a piece (1–7) |
| `/c4 cancel` | Cancel your active game |
| `/build` | Get LoL item build recommendation |

## League of Legends — `/build`

### Setup

1. Go to [https://developer.riotgames.com](https://developer.riotgames.com) and sign in with your Riot account
2. On the dashboard, copy your **Development API Key** (free, regenerates every 24 hours)
3. Add it to your `.env`: `RIOT_API_KEY=RGAPI-xxxxxxxx-xxxx-...`
4. Run `npm run deploy-commands` to register the `/build` slash command

### Usage

```
/build riotId:"Doublelift#NA1" region:na1 champion:Jinx role:bot
/build riotId:"Faker#KR1" region:kr champion:Ahri role:mid livecomp:true
```

**Options:**
| Option | Required | Description |
|--------|----------|-------------|
| `riotid` | ✅ | Riot ID in `GameName#TAG` format |
| `region` | ✅ | Server (na1, euw1, kr, etc.) |
| `champion` | ✅ | Champion name (e.g., Ahri, DrMundo) |
| `role` | ✅ | top / jg / mid / bot / sup |
| `patch` | ❌ | Patch version (defaults to latest) |
| `livecomp` | ❌ | Check live game for adjustments (default: true) |

### How It Works

1. **Resolves** your Riot ID → PUUID via Account-V1
2. **Fetches** your recent match history (up to 50 ranked games) via Match-V5
3. **Filters** matches by champion + role, extracts core item builds
4. **Scores** builds using Laplace-smoothed winrate, frequency, and recency
5. **If in-game**: reads enemy team via Spectator-V5 and suggests counter-build adjustments

### Embed Sections

- 🟨 **Player-fit build** — your best-performing core items (≥8 games required)
- 🟦 **Fallback build** — when personal data is insufficient (shows confidence tier)
- 🟥 **Live match adjustments** — targeted item pivots based on enemy team comp

### Rate Limits & Caching

| What | TTL | Notes |
|------|-----|-------|
| Data Dragon (patches, champions, items) | 6 hours | No API key needed |
| Account lookups | 30 min | |
| Match IDs | 10 min | |
| Match details | 1 hour | Matches don't change |
| Spectator data | 1 min | |
| Build results | 3 min | Keyed by puuid+champ+role+patch |

The free dev key allows **20 requests/second** and **100 requests/2 minutes**. The built-in rate limiter and cache ensure personal use stays within these limits.

### Data Sources

All data comes from official Riot sources only:
- **Riot Account-V1** — Riot ID → PUUID resolution
- **Match-V5** — Match history and participant stats
- **Spectator-V5** — Live game detection
- **Data Dragon** — Static game data (champions, items, patches)
- **leagueoflegends.com Champions Page** — Champion roster refreshed daily; detects new champions before Data Dragon is updated
- **leagueoflegends.com Patch Notes** — Item changes detected from official patch notes; Data Dragon provides canonical item stats after refresh

No scraping of u.gg, op.gg, or any third-party service.

## Running Tests

```bash
npm test
```

Tests cover:
- Cell name ↔ index mapping (all 9 cells, case-insensitive, invalid inputs)
- Win detection (rows, columns, diagonals for X and O)
- Draw detection (full board, not-full board)
- `makeMove` validation (wrong turn, occupied cell, finished game, winning move, draw move)
- Comp inference mapping (enemy champions → traits → adjustments)
- Build scoring (player-fit selection, Laplace smoothing, fallback tiers)
- Match analyzer (role filtering, item core extraction, core aggregation)

## Production Guidance A7A

> **⚠️ Do not use `.env` files in production.** Use your platform's secret management:
>
> - **Docker**: Use `docker secret` or environment variables in your compose file
> - **Cloud platforms** (Railway, Render, Fly.io): Use the built-in environment variable settings
> - **Kubernetes**: Use Kubernetes Secrets
> - **AWS**: Use AWS Secrets Manager or Parameter Store
> - **Self-hosted**: Export environment variables in your shell profile or systemd unit file
>
> The bot reads `DISCORD_TOKEN` and `CLIENT_ID` from `process.env` — any method that sets real environment variables will work.

## Building for Production

```bash
npm run build    # Compiles TypeScript to dist/
npm start        # Runs the compiled JavaScript
```

## License

MIT
