const { SlashCommandBuilder, AttachmentBuilder, ActionRowBuilder, StringSelectMenuBuilder, ChannelType } = require('discord.js');
const { add, guard, needPremium, needManager, fail, parseTime } = require('./registry');
const { say, send, panel, payload, addedPanel } = require('../ui');
const { str } = require('../emojis');
const { cardInfo, fmt } = require('../util');
const { nowPlayingCard, queueCard } = require('../cards');
const { playerPayload, setNowPlaying, rememberSearch, cardOrReply } = require('../music');
const settings = require('../settings');
const playback = require('../playback');
const twentyfour = require('../twentyfour');

const cat = { category: 'music' };
const q = (o, d = 'Song name or link') => o.setName('query').setDescription(d).setRequired(true);
const pos = (o, d = 'Position in the queue') => o.setName('position').setDescription(d).setMinValue(1).setRequired(true);

/** Searches + queues. opts: { next, source } */
async function playQuery(i, query, opts = {}) {
  if (!(await guard(i, false))) return;
  await i.deferReply();
  try {
    const cfg = await settings.get(i.guildId);
    const p = await playback.ensurePlayer(i.client, i.guild, { voiceChannelId: i.member.voice.channelId, textChannelId: i.channelId });
    if (p.voiceChannelId !== i.member.voice.channelId) return say(i, 'warn', 'Join my voice channel first.');
    if (!cfg.announceChannelId) p.textChannelId = i.channelId;
    const r = await playback.enqueue(i.client, p, query, i.user, cfg, opts);
    await cardOrReply(p, i, r, addedPanel(r));
  } catch (e) { await fail(i, e); }
}

/** Shows the top results in a dropdown so the user can pick one. */
async function searchMenu(i, query, source) {
  if (!i.member.voice.channel) return say(i, 'warn', 'Join a voice channel first.', true);
  await i.deferReply();
  try {
    const res = await playback.search(i.client, query, i.user, source);
    const tracks = (res?.tracks ?? []).slice(0, 10);
    if (!tracks.length || res.loadType === 'error') return say(i, 'cross', 'No results. Try different words or paste a link.');
    const menu = new StringSelectMenuBuilder().setCustomId(`sr:${i.user.id}`).setPlaceholder('Choose a track to play')
      .addOptions(tracks.map((t, n) => ({ label: `${n + 1}. ${t.info.title}`.slice(0, 100), description: t.info.author.slice(0, 100), value: String(n) })));
    const m = await i.editReply(payload(panel({
      title: `${str('note')} Results`,
      lines: [`-# “${query.slice(0, 60)}”`, ...tracks.map((t, n) => `\`${n + 1}.\` [${t.info.title.slice(0, 70)}](${t.info.uri}) — ${t.info.author.slice(0, 30)} \`${t.info.isStream ? 'LIVE' : fmt(t.info.duration)}\``)],
      footer: 'Pick a track below — expires in 2 minutes', rows: [new ActionRowBuilder().addComponents(menu)] })));
    rememberSearch(m.id, i.user.id, tracks);
  } catch (e) { await fail(i, e); }
}

add(new SlashCommandBuilder().setName('play').setDescription('Play a song or playlist from a name or link').addStringOption((o) => q(o)), (i) => playQuery(i, i.options.getString('query')), cat);
add(new SlashCommandBuilder().setName('playnext').setDescription('Queue a song to play right after the current one').addStringOption((o) => q(o)), (i) => playQuery(i, i.options.getString('query'), { next: true }), cat);
add(new SlashCommandBuilder().setName('search').setDescription('Search and pick a track from the results').addStringOption((o) => q(o, 'What to search for')), (i) => searchMenu(i, i.options.getString('query')), cat);

add(new SlashCommandBuilder().setName('pause').setDescription('Pause the music'), async (i) => {
  const p = await guard(i); if (!p) return;
  await p.pause(); say(i, 'pause', 'Paused');
}, cat);
add(new SlashCommandBuilder().setName('resume').setDescription('Resume the music'), async (i) => {
  const p = await guard(i); if (!p) return;
  await p.resume(); say(i, 'play', 'Resumed');
}, cat);
add(new SlashCommandBuilder().setName('skip').setDescription('Skip to the next track'), async (i) => {
  const p = await guard(i); if (!p) return;
  await p.skip(0, false); say(i, 'next', 'Skipped');
}, cat);
add(new SlashCommandBuilder().setName('skipto').setDescription('Jump to a track in the queue').addIntegerOption((o) => pos(o)), async (i) => {
  const p = await guard(i); if (!p) return;
  const n = i.options.getInteger('position');
  if (n > p.queue.tracks.length) return say(i, 'cross', `The queue only has ${p.queue.tracks.length} tracks.`, true);
  await p.skip(n, false); say(i, 'next', `Skipped to track **#${n}**`);
}, cat);
add(new SlashCommandBuilder().setName('previous').setDescription('Play the previous track'), async (i) => {
  const p = await guard(i); if (!p) return;
  if (!(await playback.previous(p))) return say(i, 'cross', 'There is no previous track.', true);
  say(i, 'prev', 'Playing the previous track');
}, cat);
add(new SlashCommandBuilder().setName('stop').setDescription('Stop the music and clear the queue'), async (i) => {
  const p = await guard(i); if (!p) return;
  const cfg = await settings.get(i.guildId);
  await playback.stop(p, cfg);
  say(i, 'stop', cfg.twentyFourSeven ? 'Stopped and cleared the queue (staying in 24/7 mode)' : 'Stopped the music and left the channel');
}, cat);
add(new SlashCommandBuilder().setName('leave').setDescription('Disconnect the bot from the voice channel'), async (i) => {
  const p = await guard(i, false, true); if (!p) return;
  if (p === true) return say(i, 'cross', "I'm not in a voice channel.", true);
  await p.destroy(); say(i, 'stop', 'Disconnected');
}, cat);
add(new SlashCommandBuilder().setName('join').setDescription('Make the bot join your voice channel'), async (i) => {
  if (!(await guard(i, false))) return;
  try {
    const p = await playback.ensurePlayer(i.client, i.guild, { voiceChannelId: i.member.voice.channelId, textChannelId: i.channelId });
    say(i, 'check', `Joined <#${p.voiceChannelId}>`);
  } catch (e) { fail(i, e); }
}, cat);

add(new SlashCommandBuilder().setName('seek').setDescription('Jump to a time in the track')
  .addStringOption((o) => o.setName('time').setDescription('e.g. 1:30, 90, 1m30s').setRequired(true)), async (i) => {
  const p = await guard(i); if (!p) return;
  const ms = parseTime(i.options.getString('time'));
  const cur = p.queue.current.info;
  if (ms == null) return say(i, 'cross', 'Use a time like `1:30`, `90` or `1m30s`.', true);
  if (cur.isStream || !cur.isSeekable) return say(i, 'cross', "This track can't be seeked.", true);
  await p.seek(Math.min(ms, cur.duration - 500)); say(i, 'play', `Seeked to **${fmt(Math.min(ms, cur.duration))}**`);
}, cat);
const skipBy = (name, desc, dir) => add(new SlashCommandBuilder().setName(name).setDescription(desc)
  .addIntegerOption((o) => o.setName('seconds').setDescription('How many seconds (default 10)').setMinValue(1).setMaxValue(600)), async (i) => {
  const p = await guard(i); if (!p) return;
  const cur = p.queue.current.info;
  if (cur.isStream || !cur.isSeekable) return say(i, 'cross', "This track can't be seeked.", true);
  const to = Math.max(0, Math.min(cur.duration - 500, p.position + dir * (i.options.getInteger('seconds') ?? 10) * 1000));
  await p.seek(to); say(i, dir > 0 ? 'next' : 'prev', `Now at **${fmt(to)}**`);
}, cat);
skipBy('forward', 'Skip forward in the track', 1);
skipBy('rewind', 'Go back in the track', -1);
add(new SlashCommandBuilder().setName('replay').setDescription('Restart the current track'), async (i) => {
  const p = await guard(i); if (!p) return;
  if (p.queue.current.info.isStream) return say(i, 'cross', "Live streams can't be restarted.", true);
  await p.seek(0); say(i, 'loop', 'Restarted the track');
}, cat);

add(new SlashCommandBuilder().setName('volume').setDescription('Set the volume')
  .addIntegerOption((o) => o.setName('level').setDescription('1-100').setMinValue(1).setMaxValue(100).setRequired(true)), async (i) => {
  const p = await guard(i); if (!p) return;
  const v = i.options.getInteger('level'); await p.setVolume(v);
  say(i, v > 50 ? 'volup' : 'voldown', `Volume: **${v}%**`);
}, cat);
add(new SlashCommandBuilder().setName('loop').setDescription('Set the loop mode')
  .addStringOption((o) => o.setName('mode').setDescription('Loop mode').setRequired(true)
    .addChoices({ name: 'Off', value: 'off' }, { name: 'Track', value: 'track' }, { name: 'Queue', value: 'queue' })), async (i) => {
  const p = await guard(i); if (!p) return;
  await p.setRepeatMode(i.options.getString('mode')); say(i, 'loop', `Loop: **${p.repeatMode}**`);
}, cat);
add(new SlashCommandBuilder().setName('shuffle').setDescription('Shuffle the queue'), async (i) => {
  const p = await guard(i); if (!p) return;
  await p.queue.shuffle(); say(i, 'shuffle', 'Queue shuffled');
}, cat);
add(new SlashCommandBuilder().setName('autoplay').setDescription('Keep playing similar songs when the queue ends'), async (i) => {
  const p = await guard(i); if (!p) return;
  p.set('autoplay', !p.get('autoplay')); say(i, 'autoplay', `Autoplay: **${p.get('autoplay') ? 'On' : 'Off'}**`);
}, cat);

add(new SlashCommandBuilder().setName('nowplaying').setDescription('Show the current track (updates live)'), async (i) => {
  const p = await guard(i, true, false); if (!p) return;
  await i.deferReply();
  const m = await i.editReply(await playerPayload(p));
  if (m) setNowPlaying(p, m);
}, cat);
add(new SlashCommandBuilder().setName('queue').setDescription('Show the queue'), async (i) => {
  const p = await guard(i, true, false); if (!p) return;
  await i.deferReply();
  const total = p.queue.tracks.length;
  const ms = p.queue.tracks.reduce((a, t) => a + (t.info.isStream ? 0 : t.info.duration), 0);
  const png = await queueCard(cardInfo(p.queue.current), p.queue.tracks.map(cardInfo), total + 1, ms + p.queue.current.info.duration);
  i.editReply(payload(panel({ image: 'attachment://queue.png' }), { files: [new AttachmentBuilder(png, { name: 'queue.png' })] }));
}, cat);
add(new SlashCommandBuilder().setName('remove').setDescription('Remove a track from the queue').addIntegerOption((o) => pos(o)), async (i) => {
  const p = await guard(i); if (!p) return;
  const n = i.options.getInteger('position');
  if (n > p.queue.tracks.length) return say(i, 'cross', `The queue only has ${p.queue.tracks.length} tracks.`, true);
  const [t] = p.queue.tracks.splice(n - 1, 1); say(i, 'trash', `Removed **${t.info.title}**`);
}, cat);
add(new SlashCommandBuilder().setName('move').setDescription('Move a track to another position')
  .addIntegerOption((o) => o.setName('from').setDescription('Current position').setMinValue(1).setRequired(true))
  .addIntegerOption((o) => o.setName('to').setDescription('New position').setMinValue(1).setRequired(true)), async (i) => {
  const p = await guard(i); if (!p) return;
  const len = p.queue.tracks.length, from = i.options.getInteger('from'), to = i.options.getInteger('to');
  if (from > len || to > len) return say(i, 'cross', `The queue only has ${len} tracks.`, true);
  const [t] = p.queue.tracks.splice(from - 1, 1); p.queue.tracks.splice(to - 1, 0, t);
  say(i, 'queue', `Moved **${t.info.title}** to position **#${to}**`);
}, cat);
add(new SlashCommandBuilder().setName('clear').setDescription('Clear the queue (keeps the current track)'), async (i) => {
  const p = await guard(i); if (!p) return;
  const n = p.queue.tracks.length; p.queue.tracks.splice(0); say(i, 'trash', `Cleared **${n}** tracks`);
}, cat);
add(new SlashCommandBuilder().setName('removedupes').setDescription('Remove duplicate tracks from the queue'), async (i) => {
  const p = await guard(i); if (!p) return;
  const seen = new Set([p.queue.current.info.uri]);
  const before = p.queue.tracks.length;
  const keep = p.queue.tracks.filter((t) => !seen.has(t.info.uri) && seen.add(t.info.uri));
  p.queue.tracks.splice(0, before, ...keep);
  say(i, 'check', `Removed **${before - keep.length}** duplicates`);
}, cat);
add(new SlashCommandBuilder().setName('grab').setDescription('Send the current track to your DMs'), async (i) => {
  const p = await guard(i, true, false); if (!p) return;
  const t = p.queue.current.info;
  const card = panel({ thumb: t.artworkUrl ?? undefined, lines: [`**${str('heart')} Saved from ${i.guild.name}**`, `[${t.title}](${t.uri})`, `-# ${t.author} • ${t.isStream ? 'LIVE' : fmt(t.duration)}`] });
  try { await i.user.send(payload(card)); say(i, 'check', 'Sent to your DMs', true); }
  catch { say(i, 'cross', 'I could not DM you — check your privacy settings.', true); }
}, cat);

add(new SlashCommandBuilder().setName('247').setDescription('Premium: keep the bot in a voice channel 24/7')
  .addChannelOption((o) => o.setName('channel').setDescription('Voice channel (default: yours)').addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)),
async (i) => {
  if (!(await needManager(i)) || !(await needPremium(i, '24/7 mode'))) return;
  const cfg = await settings.get(i.guildId);
  if (cfg.twentyFourSeven && !i.options.getChannel('channel')) {
    await settings.save(i.guildId, { twentyFourSeven: false }, i.user.id);
    await twentyfour.sync(i.client, i.guildId);
    return say(i, 'unlock', '24/7 mode is now **off**');
  }
  const ch = i.options.getChannel('channel') ?? i.member.voice.channel;
  if (!ch) return say(i, 'warn', 'Join a voice channel or pick one with the `channel` option.', true);
  await i.deferReply();
  try {
    await settings.save(i.guildId, { twentyFourSeven: true, vc247: ch.id, text247: i.channelId }, i.user.id);
    await twentyfour.sync(i.client, i.guildId);
    say(i, 'lock', `24/7 mode is **on** — I'll stay in <#${ch.id}>. Run \`/247\` again to turn it off.`);
  } catch (e) { fail(i, e); }
}, { category: 'setup', premium: true });

module.exports = { playQuery, searchMenu };
