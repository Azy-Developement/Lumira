// Runs inside every shard as client.dash. The dashboard (manager process) calls these via broadcastEval.
const { PermissionFlagsBits: P, ChannelType: CT } = require('discord.js');
const settings = require('./settings');
const playback = require('./playback');
const playlists = require('./playlists');
const { UserError } = require('./errors');
const { prettySource } = require('./util');
const botstate = require('./botstate');

const fail = (status, error) => ({ ok: false, status, error });
const clamp = (v, min, max) => {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) throw new UserError('Invalid number.');
  return Math.min(max, Math.max(min, n));
};

module.exports = function createDashApi(client) {
  const lava = () => client.lavalink;

  const view = (t) => ({
    id: t.encoded, identifier: t.info.identifier, title: t.info.title, author: t.info.author, uri: t.info.uri,
    duration: t.info.isStream ? 0 : t.info.duration, stream: !!t.info.isStream, seekable: t.info.isSeekable !== false,
    artwork: t.info.artworkUrl ?? null, sourceName: t.info.sourceName, source: prettySource(t.info.sourceName),
    requester: t.requester?.username ?? null,
  });

  function state(guildId) {
    const p = lava().getPlayer(guildId);
    if (!p) return { guildId, active: false };
    const vc = client.guilds.cache.get(guildId)?.channels.cache.get(p.voiceChannelId);
    const cur = p.queue.current;
    const tracks = p.queue.tracks;
    return {
      guildId, active: true, voiceChannelId: p.voiceChannelId, voiceChannelName: vc?.name ?? null,
      listeners: vc ? vc.members.filter((m) => !m.user.bot).size : 0,
      current: cur ? view(cur) : null, paused: !!p.paused, position: cur ? Math.floor(p.position ?? 0) : 0,
      volume: p.volume, repeat: p.repeatMode, autoplay: !!p.get('autoplay'), filter: p.get('filter') ?? 'off',
      queue: tracks.slice(0, 300).map(view), queueTotal: tracks.length,
      queueMs: tracks.reduce((a, t) => a + (t.info.isStream ? 0 : t.info.duration), 0),
    };
  }

  // ---- live push to the dashboard (through the shard -> manager IPC channel) ----
  const last = new Map();
  const send = (guildId, s) => { try { client.shard?.send({ dash: 'state', guildId, state: s })?.catch?.(() => {}); } catch { /* manager gone */ } };
  function push(guildId, force = false) {
    const s = state(guildId);
    const key = JSON.stringify({ ...s, position: 0 });
    if (force || last.get(guildId) !== key) { last.set(guildId, key); send(guildId, s); }
    return s;
  }
  function tick() {
    const players = lava().players;
    for (const p of players.values()) push(p.guildId);
    for (const gid of [...last.keys()]) if (!players.has(gid)) { push(gid, true); last.delete(gid); }
  }

  async function resolve(guildId, userId) {
    const guild = client.guilds.cache.get(guildId);
    if (!guild) return {};
    const member = guild.members.cache.get(userId) ?? await guild.members.fetch(userId).catch(() => null);
    return { guild, member };
  }

  const api = {
    start() { setInterval(() => { try { tick(); } catch (e) { console.error('[dash] tick', e); } }, 1000).unref(); },
    state,
    // ---- owner tools (called through broadcastEval from /owner) ----
    refreshState: () => { botstate.invalidate(); return true; },
    async sweep(reason) { // maintenance: say goodbye and disconnect every player
      let n = 0;
      for (const p of [...lava().players.values()]) {
        client.channels.cache.get(p.textChannelId)?.send(require('./ui').note('warn', `The bot is going into maintenance — ${reason || 'back soon'}. Playback stopped.`)).catch(() => {});
        await p.destroy().catch(() => {}); n++;
      }
      return n;
    },
    setStatus(text) { client.user.setActivity(text); return true; },
    playing: () => [...lava().players.values()].map((p) => ({ guildId: p.guildId, title: p.queue.current?.info.title ?? null, artwork: p.queue.current?.info.artworkUrl ?? null, paused: !!p.paused,
      listeners: client.guilds.cache.get(p.guildId)?.channels.cache.get(p.voiceChannelId)?.members.filter((m) => !m.user.bot).size ?? 0 })),
    activePlayers: () => [...lava().players.values()].map((p) => ({ guild: client.guilds.cache.get(p.guildId)?.name ?? p.guildId, track: p.queue.current?.info.title ?? null, queue: p.queue.tracks.length })),
    guildList: () => client.guilds.cache.map((g) => ({ id: g.id, name: g.name, members: g.memberCount })),
    leaveGuild: async (id) => { const g = client.guilds.cache.get(id); if (!g) return null; const name = g.name; await g.leave(); return name; },
    invalidate: (guildId) => { settings.invalidate(guildId); return true; },
    sync247: async (guildId) => { await require('./twentyfour').sync(client, guildId); return true; },

    async access(guildId, userId) {
      const { guild, member } = await resolve(guildId, userId);
      if (!guild) return { inGuild: false, botMissing: true };
      if (!member) return { inGuild: false };
      const cfg = await settings.get(guildId);
      const manage = guild.ownerId === userId || member.permissions.has(P.ManageGuild);
      return { inGuild: true, manage, canControl: manage || settings.canControl(member, cfg), voiceChannelId: member.voice?.channelId ?? null };
    },

    guildInfo(guildId) {
      const g = client.guilds.cache.get(guildId);
      if (!g) return null;
      const chans = (types) => g.channels.cache.filter((c) => types.includes(c.type)).sort((a, b) => a.rawPosition - b.rawPosition).map((c) => ({ id: c.id, name: c.name }));
      return {
        id: g.id, name: g.name, icon: g.icon, memberCount: g.memberCount,
        voice: chans([CT.GuildVoice, CT.GuildStageVoice]), text: chans([CT.GuildText, CT.GuildAnnouncement]),
        roles: g.roles.cache.filter((r) => !r.managed && r.id !== g.id).sort((a, b) => b.position - a.position)
          .map((r) => ({ id: r.id, name: r.name, color: r.hexColor })),
      };
    },

    async search(query, user) {
      const q = String(query ?? '').trim().slice(0, 300);
      if (!q) return fail(400, 'Type something to search.');
      const blocked = await botstate.gate(client, user?.id, null);
      if (blocked) return fail(503, blocked.message.replace(/\*\*/g, ''));
      try {
        const r = await playback.search(client, q, { id: user?.id, username: user?.username });
        if (!r?.tracks?.length || r.loadType === 'error') return { ok: true, loadType: 'empty', playlist: null, tracks: [] };
        const isList = r.loadType === 'playlist';
        return {
          ok: true, loadType: r.loadType, playlist: isList ? { title: r.playlist?.title ?? 'Playlist', count: r.tracks.length } : null,
          tracks: r.tracks.slice(0, 25).map(view),
        };
      } catch (e) {
        if (e instanceof UserError) return fail(503, e.message);
        console.error('[dash] search', e);
        return fail(503, 'The music node is unavailable right now.');
      }
    },

    async exec(guildId, userId, action, d = {}) {
      try {
        const { guild, member } = await resolve(guildId, userId);
        if (!guild) return fail(404, 'The bot is not in this server.');
        if (!member) return fail(403, 'You are not a member of this server.');
        const blocked = await botstate.gate(client, userId, guildId);
        if (blocked) return fail(blocked.kind === 'maintenance' ? 503 : 403, blocked.message.replace(/\*\*/g, ''));
        const cfg = await settings.get(guildId);
        const manage = guild.ownerId === userId || member.permissions.has(P.ManageGuild);
        const requester = { id: userId, username: member.user.username };
        const done = () => ({ ok: true, state: push(guildId, true) });

        if (action === 'play' || action === 'playTracks') {
          let p = lava().getPlayer(guildId);
          if (!p) {
            const ch = guild.channels.cache.get(d.voiceChannelId || member.voice?.channelId);
            if (!ch || !ch.isVoiceBased()) return fail(400, 'Pick a voice channel first, or join one on Discord.');
            if (!ch.permissionsFor(member).has([P.ViewChannel, P.Connect])) return fail(403, 'You cannot join that voice channel.');
            if (!ch.permissionsFor(guild.members.me).has([P.ViewChannel, P.Connect, P.Speak])) return fail(403, 'I need Connect and Speak permissions in that channel.');
            p = await playback.ensurePlayer(client, guild, { voiceChannelId: ch.id });
          }
          if (action === 'play') {
            const q = String(d.query ?? '').trim().slice(0, 300);
            if (!q) return fail(400, 'Type something to play.');
            await playback.enqueue(client, p, q, requester, cfg, { next: !!d.next });
          } else {
            if (!Array.isArray(d.tracks) || !d.tracks.length) return fail(400, 'This playlist is empty.');
            let t = d.tracks.slice(0, playlists.LIMITS.tracks).map(playlists.sanitizeTrack).map((x) => playlists.toLavalink(x, requester));
            if (d.shuffle) t = t.sort(() => Math.random() - 0.5);
            await playback.addTracks(p, t, cfg);
          }
          return done();
        }

        const p = lava().getPlayer(guildId);
        if (!p) return fail(409, 'Nothing is playing right now.');
        if (!(manage || settings.canControl(member, cfg))) return fail(403, 'Only members with the DJ role can control the player.');
        const len = p.queue.tracks.length;

        switch (action) {
          case 'pause': await p.pause(); break;
          case 'resume': await p.resume(); break;
          case 'skip': await p.skip(0, false); break;
          case 'previous': if (!(await playback.previous(p))) return fail(409, 'There is no previous track.'); break;
          case 'stop': await playback.stop(p, cfg); break;
          case 'seek': {
            const cur = p.queue.current;
            if (!cur || cur.info.isStream || cur.info.isSeekable === false) return fail(409, 'This track cannot be seeked.');
            await p.seek(clamp(d.position, 0, cur.info.duration));
            break;
          }
          case 'volume': await p.setVolume(clamp(d.volume, 0, 100)); break;
          case 'loop':
            if (!['off', 'track', 'queue'].includes(d.mode)) return fail(400, 'Invalid loop mode.');
            await p.setRepeatMode(d.mode); break;
          case 'shuffle': await p.queue.shuffle(); break;
          case 'autoplay': p.set('autoplay', d.enabled === undefined ? !p.get('autoplay') : !!d.enabled); break;
          case 'filter':
            if (!playback.FILTERS.includes(d.type)) return fail(400, 'Unknown filter.');
            await playback.applyFilter(p, d.type); break;
          case 'clear': p.queue.tracks.splice(0); break;
          case 'remove': {
            if (!len) return fail(409, 'Queue is empty.');
            const i = clamp(d.index, 0, len - 1);
            if (d.id && p.queue.tracks[i]?.encoded !== d.id) return fail(409, 'The queue changed, try again.');
            p.queue.tracks.splice(i, 1); break;
          }
          case 'move': {
            if (len < 2) return fail(409, 'Nothing to reorder.');
            const from = clamp(d.from, 0, len - 1), to = clamp(d.to, 0, len - 1);
            if (d.id && p.queue.tracks[from]?.encoded !== d.id) return fail(409, 'The queue changed, try again.');
            const [t] = p.queue.tracks.splice(from, 1);
            p.queue.tracks.splice(to, 0, t); break;
          }
          case 'jump': {
            if (!len) return fail(409, 'Queue is empty.');
            await p.skip(clamp(d.index, 0, len - 1) + 1, false); break;
          }
          default: return fail(400, 'Unknown action.');
        }
        return done();
      } catch (e) {
        if (e instanceof UserError) return fail(e.status, e.message);
        console.error('[dash] exec', action, e);
        return fail(500, 'Something went wrong while talking to the player.');
      }
    },
  };
  return api;
};
