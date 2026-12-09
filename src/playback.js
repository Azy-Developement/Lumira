const { EQList } = require('lavalink-client');
const settings = require('./settings');
const { UserError } = require('./errors');

/** A connected Lavalink node to search on (works without a player, e.g. for the dashboard and /search). */
function pickNode(client) {
  const nm = client.lavalink.nodeManager;
  const lu = typeof nm.leastUsedNodes === 'function' ? nm.leastUsedNodes() : nm.leastUsedNodes;
  const node = (Array.isArray(lu) ? lu[0] : null) ?? [...nm.nodes.values()].find((n) => n.connected);
  if (!node) throw new UserError('The music node is offline right now. Try again in a moment.');
  return node;
}
const search = (client, query, requester, source) => pickNode(client).search({ query, source }, requester);

/** Creates (or returns) the guild's player, joined to the given voice channel. */
async function ensurePlayer(client, guild, { voiceChannelId, textChannelId }) {
  const mgr = client.lavalink;
  const cfg = await settings.get(guild.id);
  let p = mgr.getPlayer(guild.id);
  if (!p) {
    p = mgr.createPlayer({
      guildId: guild.id, voiceChannelId, textChannelId: cfg.announceChannelId ?? textChannelId ?? undefined,
      selfDeaf: true, volume: cfg.defaultVolume,
    });
    if (cfg.autoplayDefault) p.set('autoplay', true);
  }
  if (!p.connected) await p.connect();
  return p;
}

/** Adds already-resolved tracks (respecting maxQueue) and starts playback if idle. */
async function addTracks(p, tracks, cfg, { next = false } = {}) {
  const cap = (await require('./premium').isPremium(p.guildId)) ? cfg.maxQueue : Math.min(cfg.maxQueue, 200); // free servers: 200 tracks
  const room = cap - p.queue.tracks.length;
  if (room <= 0) throw new UserError(`Queue is full (${cap} tracks).`);
  tracks = tracks.slice(0, room);
  const wasEmpty = !p.queue.current && !p.playing;
  if (next) p.queue.tracks.unshift(...tracks); else p.queue.add(tracks);
  if (!p.playing && !p.paused) await p.play();
  return { tracks, wasEmpty, position: p.queue.tracks.length };
}

/** Search + queue. Returns what was added so callers can build their own reply. */
async function enqueue(client, p, query, requester, cfg, opts = {}) {
  const res = await p.search({ query, source: opts.source }, requester);
  if (!res?.tracks?.length || res.loadType === 'error' || res.loadType === 'empty')
    throw new UserError('No results found. Try another name or a link.');
  const isList = res.loadType === 'playlist';
  const r = await addTracks(p, isList ? res.tracks : [res.tracks[0]], cfg, opts);
  return { ...r, isList, playlist: res.playlist };
}

async function previous(p) {
  const prev = p.queue.previous.shift();
  if (!prev) return false;
  p.queue.tracks.unshift(p.queue.current);
  await p.play({ clientTrack: prev });
  return true;
}

const FILTERS = ['off', 'bass', 'nightcore', 'vapor', '8d'];
async function applyFilter(p, type) {
  const f = p.filterManager;
  await f.resetFilters();
  if (type === 'bass') await f.setEQ(EQList.BassboostMedium);
  if (type === 'nightcore') await f.toggleNightcore();
  if (type === 'vapor') await f.toggleVaporwave();
  if (type === '8d') await f.toggleRotation();
  p.set('filter', type);
}

/** Stop playback. In 24/7 mode the bot stays in the channel, otherwise it leaves. */
async function stop(p, cfg) {
  if (cfg.twentyFourSeven) { await p.stopPlaying(true, false); p.set('autoplay', false); } else await p.destroy();
}

module.exports = { search, ensurePlayer, addTracks, enqueue, previous, applyFilter, stop, FILTERS };
