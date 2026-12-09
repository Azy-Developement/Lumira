const { LavalinkManager } = require('lavalink-client');

// Public nodes used as automatic backups, so one dead node never takes music down.
// Disable with LAVALINK_FALLBACKS=false (e.g. once you run your own node).
const FALLBACKS = [
  { id: 'fallback-serenetia', host: 'lavalinkv4.serenetia.com', port: 443, authorization: 'https://dsc.gg/ajidevserver', secure: true },
  { id: 'fallback-heaven', host: 'lavalink.heavencloud.in', port: 2333, authorization: 'heavencloud', secure: false },
];

/** Nodes from .env: LAVALINK_HOST/PORT/PASSWORD/SECURE or LAVALINK_NODES='[{...},{...}]', plus backup nodes */
function nodes() {
  let list = [];
  if (process.env.LAVALINK_NODES) list = JSON.parse(process.env.LAVALINK_NODES);
  else if (process.env.LAVALINK_HOST) list = [{
    id: 'main',
    host: process.env.LAVALINK_HOST,
    port: Number(process.env.LAVALINK_PORT ?? 2333),
    authorization: process.env.LAVALINK_PASSWORD ?? 'youshallnotpass',
    secure: process.env.LAVALINK_SECURE === 'true',
  }];
  if (process.env.LAVALINK_FALLBACKS !== 'false') list = [...list, ...FALLBACKS];
  const seen = new Set();
  return list.filter((n) => { const k = `${n.host}:${n.port}`; return !seen.has(k) && seen.add(k); });
}

function createManager(client) {
  const manager = new LavalinkManager({
    nodes: nodes().map((n) => ({ retryAmount: 5, retryDelay: 10000, ...n })),
    // With sharding each guild sends its voice payload through its own shard
    sendToShard: (guildId, payload) => client.guilds.cache.get(guildId)?.shard?.send(payload),
    autoSkip: true,
    client: { id: process.env.CLIENT_ID, username: 'MusicBot' },
    playerOptions: {
      defaultSearchPlatform: 'ytsearch',
      volumeDecrementer: 0.75,
      clientBasedPositionUpdateInterval: 150,
      onDisconnect: { autoReconnect: true, destroyPlayer: false },
    },
    queueOptions: { maxPreviousTracks: 25 },
  });
  client.lavalink = manager;
  client.on('raw', (d) => manager.sendRawData(d));
  return manager;
}
module.exports = { createManager };
