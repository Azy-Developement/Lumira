const { SlashCommandBuilder } = require('discord.js');
const { add, guard, fail } = require('./registry');
const { say, send, panel, addedPanel } = require('../ui');
const { str } = require('../emojis');
const { fmt } = require('../util');
const settings = require('../settings');
const playback = require('../playback');
const playlists = require('../playlists');
const { cardOrReply } = require('../music');

const name = (o, d = 'Playlist name') => o.setName('name').setDescription(d).setMaxLength(40).setRequired(true);
const total = (l) => l.tracks.reduce((a, t) => a + (t.stream ? 0 : t.duration), 0);

/** Queue a stored list (a playlist or the favourites). */
async function playStored(i, list, shuffle) {
  if (!list.tracks.length) return say(i, 'cross', 'That list is empty.', true);
  if (!(await guard(i, false))) return;
  await i.deferReply();
  try {
    const cfg = await settings.get(i.guildId);
    const p = await playback.ensurePlayer(i.client, i.guild, { voiceChannelId: i.member.voice.channelId, textChannelId: i.channelId });
    if (p.voiceChannelId !== i.member.voice.channelId) return say(i, 'warn', 'Join my voice channel first.');
    if (!cfg.announceChannelId) p.textChannelId = i.channelId;
    let tracks = list.tracks.map((t) => playlists.toLavalink(t, i.user));
    if (shuffle) tracks = tracks.sort(() => Math.random() - 0.5);
    const r = await playback.addTracks(p, tracks, cfg);
    const done = { ...r, title: list.name };
    await cardOrReply(p, i, done, addedPanel(done));
  } catch (e) { await fail(i, e); }
}

function listPanel(list, title) {
  const rows = list.tracks.slice(0, 15).map((t, n) => `\`${n + 1}.\` ${t.title.slice(0, 60)} — \`${t.stream ? 'LIVE' : fmt(t.duration)}\``);
  if (list.tracks.length > 15) rows.push(`-# …and ${list.tracks.length - 15} more`);
  return panel({ title, lines: rows.length ? rows : ['_Empty_'], footer: `${list.tracks.length} tracks • ${Math.round(total(list) / 60000)} min` });
}

/** First search hit for a text query, as a stored-track object. */
async function findTrack(i, query) {
  const r = await playback.search(i.client, query, i.user);
  if (!r?.tracks?.length || r.loadType === 'error') return null;
  return playlists.fromLavalink(r.tracks[0]);
}

add(new SlashCommandBuilder().setName('playlist').setDescription('Manage your personal playlists')
  .addSubcommand((s) => s.setName('list').setDescription('Show your playlists'))
  .addSubcommand((s) => s.setName('view').setDescription('Show the tracks in a playlist').addStringOption((o) => name(o)))
  .addSubcommand((s) => s.setName('create').setDescription('Create an empty playlist').addStringOption((o) => name(o)))
  .addSubcommand((s) => s.setName('delete').setDescription('Delete a playlist').addStringOption((o) => name(o)))
  .addSubcommand((s) => s.setName('rename').setDescription('Rename a playlist').addStringOption((o) => name(o, 'Current name'))
    .addStringOption((o) => o.setName('new_name').setDescription('New name').setMaxLength(40).setRequired(true)))
  .addSubcommand((s) => s.setName('add').setDescription('Add the current track, or a search result, to a playlist').addStringOption((o) => name(o))
    .addStringOption((o) => o.setName('query').setDescription('Song name or link (default: the current track)')))
  .addSubcommand((s) => s.setName('remove').setDescription('Remove a track from a playlist').addStringOption((o) => name(o))
    .addIntegerOption((o) => o.setName('position').setDescription('Track number').setMinValue(1).setRequired(true)))
  .addSubcommand((s) => s.setName('save').setDescription('Save the current queue as a new playlist').addStringOption((o) => name(o)))
  .addSubcommand((s) => s.setName('play').setDescription('Queue a playlist').addStringOption((o) => name(o)))
  .addSubcommand((s) => s.setName('shuffleplay').setDescription('Queue a playlist in random order').addStringOption((o) => name(o))),
async (i) => {
  const sub = i.options.getSubcommand();
  const n = i.options.getString('name');
  const uid = i.user.id;
  try {
    if (sub === 'list') {
      const ls = await playlists.list(uid);
      return say(i, 'queue', ls.length ? ls.map((l, k) => `\`${k + 1}.\` ${l.system ? str('heart') : ''} **${l.name}** — ${l.count} tracks`).join('\n') : 'You have no playlists yet. Create one with `/playlist create` or `/playlist save`.', !ls.length);
    }
    if (sub === 'create') { const l = await playlists.create(uid, n); return say(i, 'check', `Created playlist **${l.name}**`); }
    const l = sub === 'save' ? null : await playlists.getByName(uid, n);
    if (sub === 'view') return send(i, listPanel(l, `${str('queue')} ${l.name}`));
    if (sub === 'delete') { await playlists.remove(uid, String(l._id)); return say(i, 'trash', `Deleted **${l.name}**`); }
    if (sub === 'rename') { await playlists.rename(uid, String(l._id), i.options.getString('new_name')); return say(i, 'pencil', `Renamed to **${i.options.getString('new_name')}**`); }
    if (sub === 'remove') {
      const k = i.options.getInteger('position') - 1;
      if (!l.tracks[k]) return say(i, 'cross', `That playlist only has ${l.tracks.length} tracks.`, true);
      await playlists.removeTrack(uid, String(l._id), k, l.tracks[k].encoded);
      return say(i, 'trash', `Removed **${l.tracks[k].title}**`);
    }
    if (sub === 'add') {
      const query = i.options.getString('query');
      let t;
      if (query) { await i.deferReply(); t = await findTrack(i, query); if (!t) return say(i, 'cross', 'No results for that search.'); }
      else {
        const p = await guard(i, true, false); if (!p) return;
        t = playlists.fromLavalink(p.queue.current);
      }
      await playlists.addTracks(uid, l._id, [t]);
      return say(i, 'check', `Added **${t.title}** to **${l.name}**`);
    }
    if (sub === 'save') {
      const p = await guard(i, true, false); if (!p) return;
      const saved = await playlists.create(uid, n, [p.queue.current, ...p.queue.tracks].map(playlists.fromLavalink));
      return say(i, 'check', `Saved **${saved.name}** with ${saved.tracks.length} tracks`);
    }
    return playStored(i, l, sub === 'shuffleplay'); // play / shuffleplay
  } catch (e) { fail(i, e); }
}, { category: 'playlists' });

// ---------- favourites ----------
add(new SlashCommandBuilder().setName('favourite').setDescription('Your liked songs')
  .addSubcommand((s) => s.setName('add').setDescription('Add the current track to your favourites'))
  .addSubcommand((s) => s.setName('remove').setDescription('Remove a track from your favourites')
    .addIntegerOption((o) => o.setName('position').setDescription('Track number').setMinValue(1).setRequired(true)))
  .addSubcommand((s) => s.setName('list').setDescription('Show your favourites'))
  .addSubcommand((s) => s.setName('play').setDescription('Queue your favourites'))
  .addSubcommand((s) => s.setName('shuffleplay').setDescription('Queue your favourites in random order'))
  .addSubcommand((s) => s.setName('clear').setDescription('Remove every track from your favourites')),
async (i) => {
  const sub = i.options.getSubcommand();
  const uid = i.user.id;
  try {
    const fav = await playlists.favourites(uid);
    if (sub === 'list') return send(i, listPanel(fav, `${str('heart')} Your favourites`));
    if (sub === 'play' || sub === 'shuffleplay') return playStored(i, fav, sub === 'shuffleplay');
    if (sub === 'clear') { await playlists.setTracks(uid, fav._id, []); return say(i, 'trash', 'Favourites cleared'); }
    if (sub === 'remove') {
      const k = i.options.getInteger('position') - 1;
      if (!fav.tracks[k]) return say(i, 'cross', `You only have ${fav.tracks.length} favourites.`, true);
      await playlists.removeTrack(uid, String(fav._id), k, fav.tracks[k].encoded);
      return say(i, 'trash', `Removed **${fav.tracks[k].title}**`);
    }
    const p = await guard(i, true, false); if (!p) return;
    const t = playlists.fromLavalink(p.queue.current);
    if (fav.tracks.some((x) => x.encoded === t.encoded)) return say(i, 'heart', 'That track is already in your favourites.', true);
    await playlists.addTracks(uid, fav._id, [t]);
    say(i, 'heart', `Added **${t.title}** to your favourites`);
  } catch (e) { fail(i, e); }
}, { category: 'favourite' });
