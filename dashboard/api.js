const { Router, json } = require('express');
const { PermissionsBitField } = require('discord.js');
const rateLimit = require('express-rate-limit');
const discord = require('./discord');
const { HttpError } = require('./bridge');
const settings = require('../src/settings');
const premium = require('../src/premium');
const { PlayHistory } = require('../src/models');
const { prettySource } = require('../src/util');
const botstate = require('../src/botstate');
const playlists = require('../src/playlists');
const { UserError } = require('../src/errors');

const SNOWFLAKE = /^\d{15,25}$/;
const ACTIONS = new Set(['play', 'pause', 'resume', 'skip', 'previous', 'stop', 'seek', 'volume', 'loop', 'shuffle', 'autoplay', 'filter', 'remove', 'move', 'clear', 'jump']);
const INVITE_PERMS = new PermissionsBitField(['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'Connect', 'Speak', 'ManageChannels', 'MoveMembers']).bitfield;
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = (cfg, bridge) => {
  const r = Router();
  r.use(json({ limit: '64kb' }));
  r.use(rateLimit({ windowMs: 60_000, limit: 240, standardHeaders: true, legacyHeaders: false }));

  r.get('/config', wrap(async (req, res) => {
    const m = await botstate.maintenance().catch(() => null);
    res.json({ botName: cfg.botName, maintenance: m ? { reason: m.reason ?? null, since: m.since } : null });
  }));

  // ---- everything below needs a logged-in session ----
  r.use((req, res, next) => (req.session.user ? next() : res.status(401).json({ error: 'Not logged in.' })));
  const uid = (req) => req.session.user.id;

  r.param('gid', (req, res, next, v) => (SNOWFLAKE.test(v) ? next() : res.status(400).json({ error: 'Bad server id.' })));
  r.param('pid', (req, res, next, v) => (/^[a-f0-9]{24}$/.test(v) ? next() : res.status(400).json({ error: 'Bad playlist id.' })));

  const invite = (gid) => `https://discord.com/oauth2/authorize?${new URLSearchParams({
    client_id: cfg.clientId, scope: 'bot applications.commands', permissions: INVITE_PERMS.toString(), guild_id: gid, disable_guild_select: 'true',
  })}`;

  r.get('/me', (req, res) => res.json({ user: req.session.user }));

  r.get('/guilds', wrap(async (req, res) => {
    if (req.query.refresh) {
      try { req.session.guilds = discord.slimGuilds(await discord.guilds(req.session.token)); }
      catch (e) { if (e.status === 401) return req.session.destroy(() => res.status(401).json({ error: 'Session expired.' })); throw e; }
    }
    const [bot, playing] = await Promise.all([bridge.botGuilds(), bridge.playing()]);
    const list = (req.session.guilds ?? []).filter((g) => bot.has(g.id) || g.manage)
      .map((g) => ({ ...g, botIn: bot.has(g.id), inviteUrl: bot.has(g.id) ? null : invite(g.id), now: playing.get(g.id) ?? null }))
      .sort((a, b) => b.botIn - a.botIn || a.name.localeCompare(b.name));
    const stats = { servers: bot.size, players: playing.size, listeners: [...playing.values()].reduce((a, p) => a + p.listeners, 0) };
    res.json({ guilds: list, stats });
  }));

  r.get('/guilds/:gid', wrap(async (req, res) => {
    const { gid } = req.params;
    const access = await bridge.access(gid, uid(req));
    if (access.botMissing) throw new HttpError(404, 'The bot is not in this server.');
    if (!access.inGuild) throw new HttpError(403, 'You are not a member of this server.');
    const [guild, state, cfgGuild] = await Promise.all([bridge.call(gid, 'guildInfo', gid), bridge.call(gid, 'state', gid), settings.get(gid)]);
    res.json({ guild, access, settings: cfgGuild, state, premium: await premium.status(gid) });
  }));

  r.get('/guilds/:gid/history', wrap(async (req, res) => {
    const { gid } = req.params;
    if (!(await bridge.access(gid, uid(req))).inGuild) throw new HttpError(403, 'You are not a member of this server.');
    const docs = await PlayHistory.find({ guildId: gid }).sort({ at: -1 }).limit(80).lean();
    const seen = new Set(), tracks = [];
    for (const d of docs) {
      const key = d.uri || d.encoded;
      if (seen.has(key)) continue;
      seen.add(key);
      tracks.push({ id: d.encoded, encoded: d.encoded, identifier: d.identifier, title: d.title, author: d.author, uri: d.uri, duration: d.duration, stream: !!d.stream,
        seekable: d.seekable !== false, artwork: d.artwork ?? null, sourceName: d.sourceName, source: prettySource(d.sourceName) });
      if (tracks.length >= 24) break;
    }
    res.json({ tracks });
  }));

  r.put('/guilds/:gid/settings', wrap(async (req, res) => {
    const { gid } = req.params;
    const access = await bridge.access(gid, uid(req));
    if (!access.manage) throw new HttpError(403, 'You need the Manage Server permission.');
    const info = await bridge.call(gid, 'guildInfo', gid);
    if (!info) throw new HttpError(404, 'The bot is not in this server.');
    const patch = settings.sanitize(req.body ?? {}, info);
    if (patch.twentyFourSeven) {
      if (!(await premium.isPremium(gid))) throw new HttpError(403, '24/7 mode is a Premium feature for this server.');
      if (!(patch.vc247 ?? (await settings.get(gid)).vc247)) throw new HttpError(400, 'Choose a voice channel for 24/7 mode.');
    }
    const saved = await settings.save(gid, patch, uid(req));
    await bridge.call(gid, 'invalidate', gid);
    if ('twentyFourSeven' in patch || 'vc247' in patch) await bridge.call(gid, 'sync247', gid);
    res.json({ settings: saved });
  }));

  r.post('/guilds/:gid/player/:action', wrap(async (req, res) => {
    const { gid, action } = req.params;
    if (!ACTIONS.has(action)) throw new HttpError(404, 'Unknown action.');
    const out = await bridge.result(gid, 'exec', gid, uid(req), action, req.body ?? {});
    res.json({ state: out.state });
  }));

  r.get('/search', rateLimit({ windowMs: 60_000, limit: 40 }), wrap(async (req, res) => {
    const gid = SNOWFLAKE.test(req.query.guildId ?? '') ? req.query.guildId : '0';
    const out = await bridge.result(gid, 'search', String(req.query.q ?? ''), { id: uid(req), username: req.session.user.username });
    res.json(out);
  }));

  // ---- playlists (per Discord user, shared across servers) ----
  r.get('/playlists', wrap(async (req, res) => res.json({ playlists: (await playlists.list(uid(req))).map((p) => ({ ...p, id: String(p._id), _id: undefined })), limits: playlists.LIMITS })));
  r.post('/playlists', wrap(async (req, res) => {
    let tracks = [];
    if (SNOWFLAKE.test(req.body?.fromGuildId ?? '')) {
      const access = await bridge.access(req.body.fromGuildId, uid(req));
      if (!access.inGuild) throw new HttpError(403, 'You are not a member of this server.');
      const s = await bridge.call(req.body.fromGuildId, 'state', req.body.fromGuildId);
      tracks = [s.current, ...(s.queue ?? [])].filter(Boolean);
    } else if (Array.isArray(req.body?.tracks)) tracks = req.body.tracks;
    res.status(201).json({ playlist: playlists.serialize(await playlists.create(uid(req), req.body?.name, tracks)) });
  }));
  r.get('/playlists/:pid', wrap(async (req, res) => res.json({ playlist: playlists.serialize(await playlists.get(uid(req), req.params.pid)) })));
  r.patch('/playlists/:pid', wrap(async (req, res) => { await playlists.rename(uid(req), req.params.pid, req.body?.name); res.json({ ok: true }); }));
  r.delete('/playlists/:pid', wrap(async (req, res) => { await playlists.remove(uid(req), req.params.pid); res.json({ ok: true }); }));
  r.post('/playlists/:pid/tracks', wrap(async (req, res) => {
    const list = Array.isArray(req.body?.tracks) ? req.body.tracks : [req.body?.track];
    res.json({ added: await playlists.addTracks(uid(req), req.params.pid, list.slice(0, 200)) });
  }));
  r.delete('/playlists/:pid/tracks/:index', wrap(async (req, res) => {
    await playlists.removeTrack(uid(req), req.params.pid, Number(req.params.index), String(req.query.id ?? ''));
    res.json({ ok: true });
  }));
  r.post('/playlists/:pid/play', wrap(async (req, res) => {
    const { guildId, voiceChannelId, shuffle } = req.body ?? {};
    if (!SNOWFLAKE.test(guildId ?? '')) throw new HttpError(400, 'Pick a server first.');
    const pl = await playlists.get(uid(req), req.params.pid);
    const out = await bridge.result(guildId, 'exec', guildId, uid(req), 'playTracks', { tracks: pl.tracks, voiceChannelId, shuffle: !!shuffle });
    res.json({ state: out.state });
  }));

  // ---- errors ----
  r.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  // eslint-disable-next-line no-unused-vars
  r.use((err, req, res, next) => {
    if (err instanceof HttpError || err instanceof UserError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
    console.error('[Dashboard]', err);
    res.status(500).json({ error: 'Something went wrong on our side.' });
  });
  return r;
};
