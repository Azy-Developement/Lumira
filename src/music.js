const { ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder, ContainerBuilder, StringSelectMenuBuilder } = require('discord.js');
const { nowPlayingCard } = require('./cards');
const { btn, str } = require('./emojis');
const { cardInfo, fmt } = require('./util');
const settings = require('./settings');
const playback = require('./playback');
const playlists = require('./playlists');
const { UserError } = require('./errors');
const { COLOR, V2, txt, sep, gallery, panel, payload, line, note, eph, addedPanel } = require('./ui');

const b = (id, e, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setEmoji(btn(e)).setStyle(style);
const LIVE_MS = Math.max(5000, Number(process.env.LIVE_REFRESH_MS) || 10_000); // how often the now-playing card refreshes

/** Player buttons shown under the now-playing card */
function controls(player) {
  const on = (cond) => (cond ? ButtonStyle.Success : ButtonStyle.Secondary);
  return [
    new ActionRowBuilder().addComponents(
      b('mp_prev', 'prev'), b('mp_pause', player.paused ? 'play' : 'pause', ButtonStyle.Primary),
      b('mp_stop', 'stop', ButtonStyle.Danger), b('mp_next', 'next'), b('mp_loop', 'loop', on(player.repeatMode !== 'off'))),
    new ActionRowBuilder().addComponents(
      b('mp_shuffle', 'shuffle'), b('mp_voldown', 'voldown'), b('mp_volup', 'volup'),
      b('mp_autoplay', 'autoplay', on(player.get('autoplay'))), b('mp_queue', 'queue')),
    new ActionRowBuilder().addComponents(b('mp_fav', 'heart')),
  ];
}
const state = (p) => ({ position: p.position, paused: p.paused, volume: p.volume, loop: p.repeatMode, queueSize: p.queue.tracks.length });
/** Components V2 player: card image + track line + buttons, all inside one container. */
async function playerPayload(p) {
  const cur = p.queue.current;
  const png = await nowPlayingCard(cardInfo(cur), state(p));
  const line = [cur.info.author, cur.requester?.username && `Requested by ${cur.requester.username}`, `${str(p.volume === 0 ? 'mute' : 'volup')} ${p.volume}%`,
    p.repeatMode !== 'off' && `${str('loop')} ${p.repeatMode}`, p.get('autoplay') && `${str('autoplay')} autoplay`, `${str('queue')} ${p.queue.tracks.length} in queue`].filter(Boolean).join(' • ');
  const container = new ContainerBuilder().setAccentColor(COLOR)
    .addMediaGalleryComponents(gallery('attachment://nowplaying.png'))
    .addTextDisplayComponents(txt(`### [${cur.info.title.slice(0, 150)}](${cur.info.uri})\n-# ${line}`))
    .addSeparatorComponents(sep())
    .addActionRowComponents(...controls(p));
  return { flags: V2, files: [new AttachmentBuilder(png, { name: 'nowplaying.png' })], attachments: [], components: [container] };
}
/** What the card turns into when playback ends (a V2 message can't just drop its components). */
const endedPayload = (text) => payload(panel({ lines: text }), { files: [] });

/**
 * After /play & co: if the queue was idle, keep the deferred reply open so the live now-playing card
 * drops into it the moment the track starts. Otherwise just confirm what was queued.
 */
function cardOrReply(p, i, r, container) {
  if (!r.wasEmpty) return i.editReply(payload(container));
  const target = { i, container };
  p.set('npTarget', target);
  setTimeout(() => { // safety net if the node never reports a track start
    if (p.get('npTarget') === target) { p.set('npTarget', null); i.editReply(payload(container)).catch(() => {}); }
  }, 8000).unref?.();
}

// ---------- live now-playing card ----------
function stopLive(p) {
  const t = p.get('npTimer');
  if (t) clearInterval(t);
  p.set('npTimer', null);
}
function startLive(p) {
  stopLive(p);
  const t = setInterval(async () => {
    const msg = p.get('npMessage');
    if (!msg || !p.queue.current) return stopLive(p);
    const sig = `${p.paused}|${p.volume}|${p.repeatMode}|${p.get('autoplay')}|${p.queue.tracks.length}|${p.queue.current.encoded}`;
    if (p.paused && p.get('npSig') === sig) return; // nothing moves while paused
    p.set('npSig', sig);
    try { await msg.edit(await playerPayload(p)); }
    catch (e) { if (e.code === 10008 || e.code === 50001 || e.code === 10003) { p.set('npMessage', null); stopLive(p); } }
  }, LIVE_MS);
  t.unref?.();
  p.set('npTimer', t);
}
/** Makes `message` the player's live card (used by /nowplaying and when a track starts). */
function setNowPlaying(p, message) {
  const old = p.get('npMessage');
  if (old && old.id !== message.id) old.delete().catch(() => {});
  p.set('npMessage', message);
  p.set('npSig', null);
  startLive(p);
}

/** Remember what played (30 days) so the dashboard can show "Recently played". Never blocks playback. */
function recordPlay(player, track) {
  try {
    const { PlayHistory } = require('./models');
    PlayHistory.create({ ...playlists.fromLavalink(track), guildId: player.guildId, requesterId: track.requester?.id }).catch(() => {});
  } catch { /* unplayable metadata, skip */ }
}

function register(client) {
  const m = client.lavalink;
  m.nodeManager.on('connect', (n) => {
    console.log(`[Lavalink] node "${n.id}" connected`);
    require('./twentyfour').restore(client).catch((e) => console.error('[24/7]', e.message));
  });
  m.nodeManager.on('error', (n, e) => console.error(`[Lavalink] node "${n.id}" error:`, e?.message ?? e));

  m.on('trackStart', async (player, track) => {
    recordPlay(player, track);
    clearTimeout(player.get('idleTimer'));
    const target = player.get('npTarget');
    player.set('npTarget', null);
    try {
      if (target) { // the command that started playback gets the card right away
        setNowPlaying(player, await target.i.editReply(await playerPayload(player)));
        return;
      }
      const ch = client.channels.cache.get(player.textChannelId);
      if (!ch || !(await settings.get(player.guildId)).announceNowPlaying) return;
      setNowPlaying(player, await ch.send(await playerPayload(player)));
    } catch (e) { console.error('card', e); }
  });

  m.on('queueEnd', async (player, track) => {
    // Autoplay: search for something similar to the last track
    if (player.get('autoplay') && track) {
      try {
        const r = await player.search({ query: `${track.info.author} ${track.info.title} mix` }, client.user);
        const pick = r.tracks.filter((t) => t.info.uri !== track.info.uri).slice(0, 6);
        if (pick.length) { player.queue.add(pick[Math.floor(Math.random() * pick.length)]); return void (await player.play()); }
      } catch (e) { console.error('autoplay', e); }
    }
    stopLive(player);
    const done = `${str('check')} The queue has finished! Add more with \`/play\` ${str('note')}`;
    const msg = player.get('npMessage');
    if (msg) msg.edit(endedPayload(done)).catch(() => {});
    else client.channels.cache.get(player.textChannelId)?.send(line(done)).catch(() => {});
    const cfg = await settings.get(player.guildId);
    if (!cfg.twentyFourSeven) {
      clearTimeout(player.get('idleTimer'));
      player.set('idleTimer', setTimeout(() => {
        const p = m.getPlayer(player.guildId);
        if (p && !p.playing && !p.queue.current && !p.queue.tracks.length) p.destroy().catch(() => {});
      }, 60_000));
    }
  });

  m.on('trackError', (player, track, payload) => {
    console.error('trackError', payload?.exception?.message);
    client.channels.cache.get(player.textChannelId)?.send(note('cross', `Couldn't play **${track?.info?.title ?? 'this track'}**, skipping it.`)).catch(() => {});
  });
  m.on('trackStuck', (player) => player.skip(0, false).catch(() => {}));
  m.on('playerDestroy', (player) => { stopLive(player); clearTimeout(player.get('idleTimer')); player.get('npMessage')?.edit(endedPayload(`${str('stop')} Playback ended`)).catch(() => {}); });

  // Leave an empty voice channel after a minute (unless the server has 24/7 mode or turned it off)
  client.on('voiceStateUpdate', (o) => {
    const p = o.channelId && m.getPlayer(o.guild.id);
    if (!p || p.voiceChannelId !== o.channelId) return;
    setTimeout(async () => {
      const cfg = await settings.get(o.guild.id);
      if (!cfg.leaveOnEmpty || cfg.twentyFourSeven) return;
      const cur = m.getPlayer(o.guild.id);
      const ch = cur && o.guild.channels.cache.get(cur.voiceChannelId);
      if (ch && ch.members.filter((x) => !x.user.bot).size === 0) cur.destroy().catch(() => {});
    }, 60_000);
  });
}

async function button(i) {
  const p = i.client.lavalink.getPlayer(i.guildId);
  if (!p || !p.queue.current) return i.reply(eph('cross', 'Nothing is playing right now.'));
  if (i.member.voice.channelId !== p.voiceChannelId) return i.reply(eph('warn', 'Join my voice channel first.'));
  const cfg = await settings.get(i.guildId);
  if (!['mp_queue', 'mp_fav'].includes(i.customId) && !settings.canControl(i.member, cfg))
    return i.reply(eph('lock', 'Only members with the DJ role can use these buttons.'));

  switch (i.customId) {
    case 'mp_pause':
      await (p.paused ? p.resume() : p.pause());
      return i.update(await playerPayload(p));
    case 'mp_next': await p.skip(0, false); return i.deferUpdate();
    case 'mp_prev':
      if (!(await playback.previous(p))) return i.reply(eph('cross', 'There is no previous track.'));
      return i.deferUpdate();
    case 'mp_stop': await i.update(endedPayload(`${str('stop')} Playback stopped by ${i.user}`)); return playback.stop(p, cfg);
    case 'mp_shuffle': await p.queue.shuffle(); return i.reply(eph('shuffle', 'Queue shuffled'));
    case 'mp_voldown':
    case 'mp_volup': {
      const v = Math.max(0, Math.min(100, p.volume + (i.customId === 'mp_volup' ? 10 : -10)));
      await p.setVolume(v);
      return i.reply(eph(v === 0 ? 'mute' : i.customId === 'mp_volup' ? 'volup' : 'voldown', `Volume: **${v}%**`));
    }
    case 'mp_loop': {
      await p.setRepeatMode({ off: 'track', track: 'queue', queue: 'off' }[p.repeatMode]);
      await i.update(await playerPayload(p));
      return i.followUp(eph('loop', `Loop: **${p.repeatMode}**`));
    }
    case 'mp_autoplay': {
      p.set('autoplay', !p.get('autoplay'));
      await i.update(await playerPayload(p));
      return i.followUp(eph('autoplay', `Autoplay: **${p.get('autoplay') ? 'On' : 'Off'}**`));
    }
    case 'mp_fav': {
      try {
        const fav = await playlists.favourites(i.user.id);
        const t = playlists.fromLavalink(p.queue.current);
        if (fav.tracks.some((x) => x.encoded === t.encoded)) return i.reply(eph('heart', 'Already in your favourites.'));
        await playlists.addTracks(i.user.id, fav._id, [t]);
        return i.reply(eph('heart', `Added **${t.title}** to your favourites.`));
      } catch (e) { return i.reply(eph('cross', e instanceof UserError ? e.message : 'Could not save that right now.')); }
    }
    case 'mp_queue': {
      const list = p.queue.tracks.slice(0, 10).map((t, n) => `\`${n + 1}.\` ${t.info.title.slice(0, 60)} — \`${fmt(t.info.duration)}\``).join('\n');
      const more = p.queue.tracks.length > 10 ? `\n-# +${p.queue.tracks.length - 10} more` : '';
      return i.reply(payload(panel({ lines: [`${str('note')} **Now:** ${p.queue.current.info.title.slice(0, 100)}`, list || '_The queue is empty_'], footer: more.replace('\n-# ', '') || undefined }), { eph: true }));
    }
  }
}

// ---------- /search results menu ----------
const searches = new Map(); // messageId -> { userId, tracks, at }
function rememberSearch(messageId, userId, tracks) {
  searches.set(messageId, { userId, tracks, at: Date.now() });
  for (const [k, v] of searches) if (Date.now() - v.at > 120_000) searches.delete(k);
}
async function searchSelect(i) {
  const s = searches.get(i.message.id);
  if (!s) return i.update(line(`${str('cross')} This search expired — run it again.`));
  if (i.user.id !== s.userId) return i.reply(eph('lock', "This menu isn't yours — run your own search."));
  if (!i.member.voice.channel) return i.reply(eph('warn', 'Join a voice channel first.'));
  await i.deferUpdate();
  try {
    const cfg = await settings.get(i.guildId);
    const p = await playback.ensurePlayer(i.client, i.guild, { voiceChannelId: i.member.voice.channelId, textChannelId: i.channelId });
    if (p.voiceChannelId !== i.member.voice.channelId) throw new UserError('Join my voice channel first.');
    const r = await playback.addTracks(p, [s.tracks[Number(i.values[0])]], cfg);
    searches.delete(i.message.id);
    await i.editReply(payload(addedPanel(r)));
  } catch (e) {
    await i.editReply(note('cross', e instanceof UserError ? e.message : 'Could not play that track.'));
  }
}

module.exports = { register, button, controls, playerPayload, endedPayload, cardOrReply, setNowPlaying, rememberSearch, searchSelect };
