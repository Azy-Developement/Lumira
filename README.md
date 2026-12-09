<div align="center">

<img src="assets/emojis/mascot.png" width="120" alt="Lumira mascot" />

# Lumira

**A Discord music bot with a real dashboard attached.**
Slash commands, prefix commands, live now-playing cards, 24/7 mode, and a web panel you can actually control the player from.

![Node](https://img.shields.io/badge/node-%3E%3D20-3c873a?style=flat-square&logo=node.js&logoColor=white)
![discord.js](https://img.shields.io/badge/discord.js-v14-5865F2?style=flat-square&logo=discord&logoColor=white)
![Lavalink](https://img.shields.io/badge/Lavalink-v4-ff7a00?style=flat-square)
![MongoDB](https://img.shields.io/badge/MongoDB-mongoose-47A248?style=flat-square&logo=mongodb&logoColor=white)
![License](https://img.shields.io/badge/license-proprietary-red?style=flat-square)

</div>

---

## What it is

Lumira plays music in voice channels through [Lavalink](https://github.com/lavalink-devs/Lavalink), and ships with its own Express + Socket.IO dashboard so you can run the queue from a browser. It's sharded out of the box, keeps its settings in MongoDB, and has a per-server premium system you can hand out with redeem codes.

Everything the bot says is a Components V2 panel using its own custom emojis, so it looks the same everywhere and doesn't feel like a wall of embeds.

## Features

- **~90 commands** in 9 categories, all available as slash commands *and* prefix commands (`!play`, `L play`, or just `@Lumira play`)
- **Live now-playing card**, drawn with canvas and refreshed on a timer while the track plays
- **Filters**: bassboost, nightcore, vaporwave, 8D, plus karaoke, tremolo, vibrato, lowpass, speed and pitch for premium servers
- **Playlists and favourites**, including the heart button right on the player
- **24/7 mode** that survives restarts and reconnects
- **Custom voice channels** (`/vcsetup`)
- **Spotify links** through the LavaSrc plugin
- **Premium per server**, with codes, grants and expiry dates
- **Owner tools**: global maintenance mode, user and server bans, shard restart, status changes
- **Web dashboard** with Discord login, live player, drag-to-reorder queue, playlists and settings

## The dashboard

Sign in with Discord, pick a server, and control the player. It has Auto / Desktop / Mobile view modes, a Sky and a Midnight theme, and keyboard shortcuts (`Space`, `N`, `←` `→`, `M`).

```
Browser ──REST + Socket.IO──▶ dashboard (manager process)
                                   │  broadcastEval → client.dash.*
                                   ◀  shard.send({ dash: 'state' })
                               shards (bot.js) ──▶ Lavalink
Mongo: guild settings · playlists · premium · dashboard sessions
```

Security is handled in layers: OAuth `state` check, session regeneration, httpOnly + SameSite cookies stored in Mongo, helmet CSP, origin checks on writes, rate limits, and DJ/membership checks inside the shard. Settings are validated against the server's real roles and channels.

## Getting started

You'll need Node 20+, a MongoDB database, and a reachable Lavalink v4 node.

```bash
git clone https://github.com/<you>/Lumira.git
cd Lumira
npm install
cp .env.example .env     # then fill it in
npm start
```

Before you start it:

1. In the Discord Developer Portal, open **Bot** and turn on **Message Content Intent** (needed for prefix commands).
2. Open **OAuth2** and add `<DASHBOARD_URL>/auth/callback` as a redirect.
3. Put your token, client ID, client secret, Mongo URI and Lavalink details in `.env`.

On every start Lumira uploads its emojis as Application Emojis and registers its slash commands globally. Give Discord a few minutes to show them the first time.

### Environment

| Variable | What it does |
|---|---|
| `TOKEN`, `CLIENT_ID`, `CLIENT_SECRET` | Your Discord application |
| `PREFIX` | Default prefix (servers can change it) |
| `OWNER_IDS` | Comma-separated user IDs allowed to use `/owner`. Empty means the application owner |
| `LAVALINK_HOST` / `PORT` / `PASSWORD` / `SECURE` | One Lavalink node |
| `LAVALINK_NODES` | JSON array if you want several nodes |
| `LAVALINK_FALLBACKS` | Set to `false` to stop using the built-in backup nodes |
| `MONGODB_URI` | Where settings, playlists and sessions live |
| `DASHBOARD_URL`, `PORT`, `SESSION_SECRET` | Dashboard address, port and cookie secret |
| `TRUST_PROXY` | Set to `1` behind nginx or Cloudflare |
| `FREE_PREMIUM` | `true` unlocks premium everywhere, handy for demos |
| `LIVE_REFRESH_MS` | Now-playing refresh rate (minimum 5000) |
| `AUTO_DEPLOY`, `AUTO_EMOJIS` | Set to `false` to skip slash registration or emoji upload on start |

Generate a session secret with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> **Run your own Lavalink node.** Two public backup nodes are added automatically so the bot works on day one, but public nodes come and go. Once you have your own, set `LAVALINK_FALLBACKS=false`.

## Commands

Run `/help` or `!help` in Discord for the full menu.

| Category | Highlights |
|---|---|
| Music | `play` `playnext` `search` `pause` `resume` `skip` `skipto` `previous` `stop` `seek` `volume` `loop` `shuffle` `autoplay` `queue` `remove` `move` `clear` `grab` |
| Filters | `bassboost` `nightcore` `vaporwave` `8d` `clearfilters` `filter`, plus premium `karaoke` `tremolo` `vibrato` `lowpass` `speed` `pitch` |
| Playlists | `playlist list / view / create / delete / rename / add / remove / save / play / shuffleplay` |
| Favourite | `favourite add / remove / list / play / shuffleplay / clear` |
| Spotify | `spotify play / search` (needs LavaSrc on your Lavalink node) |
| Info | `help` `ping` `stats` `uptime` `nodes` `botinfo` `invite` `support` |
| Utility | `avatar` `serverinfo` `userinfo` `membercount` `prefix` |
| Setup | `setup view / prefix / dj / announce / nowplaying / volume / maxqueue / autoplay / leaveempty`, premium `247`, `vcsetup` |
| Premium | `premium status / plans / redeem` |

Short aliases exist for the common ones: `!p` `!s` `!q` `!np` `!vol` `!pl` `!fav` `!dc`. Prefixes aren't case sensitive.

## Premium

Premium is per server.

| | Free | Premium |
|---|---|---|
| Music, playlists, basic filters | yes | yes |
| Queue size | 200 tracks | 1000 tracks |
| 24/7 mode | no | yes |
| Advanced filters | no | yes |

As the owner you can generate codes with `/premium genkey days:30 count:3`, and members with **Manage Server** redeem them using `/premium redeem code:LUMI-…`. You can also grant a server directly with `/premium grant`, or remove it with `/premium revoke`.

## Owner tools

Only IDs in `OWNER_IDS` can use `/owner`, and it's hidden from `/help`.

| Command | What it does |
|---|---|
| `maintenance on / off / status` | Refuses every command, button, menu and dashboard action for non-owners, with your reason shown. State is stored in Mongo, so it survives restarts and hits every shard at once |
| `ban` `unban` `banlist` | Block users from the bot |
| `banserver` `unbanserver` | Block a server. The bot leaves, and leaves again if re-invited |
| `servers` `players` `leaveserver` | See the biggest servers and active players across shards |
| `setstatus` | Change the bot's status |
| `restart` | Respawn every shard |

## Project layout

```
index.js            shard manager, dashboard, auto deploy
bot.js              per-shard client
src/commands/       commands, one file per category
src/music.js        player events and the live card
src/cards.js        canvas now-playing card
src/help.js         help menu
src/prefix.js       prefix command adapter
src/dashApi.js      bridge between dashboard and shards
dashboard/          Express + Socket.IO + static UI
assets/             emojis and fonts
```

## Credits

- Built with [discord.js](https://discord.js.org), [lavalink-client](https://github.com/Tomato6966/lavalink-client), [Mongoose](https://mongoosejs.com) and [@napi-rs/canvas](https://github.com/Brooooooklyn/canvas)
- Card font: [Poppins](https://fonts.google.com/specimen/Poppins), used under the SIL Open Font License

## License

Lumira is **source-available, not open source.** You can read the code and run an unmodified copy for personal use. You can't modify it, redistribute it, sell it, rebrand it, or claim it as your own.

| Allowed | Not allowed |
|---|---|
| Read and study the code | Modify or edit anything |
| Run it unmodified for personal use | Claim ownership or remove credits |
| Fork on GitHub to view or propose changes | Re-upload, share, or sell it |
| | Commercial use or public hosting |
| | Train AI models on it |

Full terms in [LICENSE](LICENSE). Copyright (c) 2026 Azy Development. All rights reserved.
