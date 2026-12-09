const { SlashCommandBuilder, version: djsVersion } = require('discord.js');
const { add } = require('./registry');
const { say, send, panel } = require('../ui');
const { str } = require('../emojis');
const { inviteUrl, supportUrl } = require('../links');
const pkg = require('../../package.json');

const cat = { category: 'info' };
const dur = (ms) => {
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return `${d ? `${d}d ` : ''}${h ? `${h}h ` : ''}${m}m ${s % 60}s`;
};
const sum = (a) => a.reduce((x, y) => x + y, 0);

add(new SlashCommandBuilder().setName('help').setDescription('Show the help menu')
  .addStringOption((o) => o.setName('command').setDescription('Get details about one command')), (i) => require('../help').command(i), cat);

add(new SlashCommandBuilder().setName('ping').setDescription('Check the bot latency'), async (i) => {
  const t = Date.now();
  await say(i, 'loading', 'Pinging…');
  await send(i, panel({ lines: [`**${str('check')} Pong!**`, `-# Response \`${Date.now() - t}ms\` • Gateway \`${Math.round(i.client.ws.ping)}ms\``] }));
}, cat);

add(new SlashCommandBuilder().setName('stats').setDescription('Bot statistics'), async (i) => {
  await i.deferReply();
  const sh = i.client.shard;
  const [guilds, players] = sh
    ? await Promise.all([sh.fetchClientValues('guilds.cache.size').then(sum), sh.broadcastEval((c) => c.lavalink.players.size).then(sum)])
    : [i.client.guilds.cache.size, i.client.lavalink.players.size];
  await send(i, panel({
    title: `${str('info')} ${i.client.user.username}`, thumb: i.client.user.displayAvatarURL({ size: 256 }),
    lines: [`**Servers** \`${guilds}\` • **Players** \`${players}\` • **Shards** \`${sh?.count ?? 1}\``,
      `**Uptime** \`${dur(process.uptime() * 1000)}\` • **Memory** \`${Math.round(process.memoryUsage().rss / 1048576)} MB\``],
    footer: `Gateway ${Math.round(i.client.ws.ping)}ms • Node ${process.version} • discord.js ${djsVersion}`,
  }));
}, cat);

add(new SlashCommandBuilder().setName('uptime').setDescription('How long the bot has been online'), (i) => say(i, 'check', `Online for **${dur(process.uptime() * 1000)}**`), cat);

add(new SlashCommandBuilder().setName('nodes').setDescription('Show the music node status'), async (i) => {
  const nodes = [...i.client.lavalink.nodeManager.nodes.values()];
  const lines = nodes.map((n) => `${n.connected ? str('check') : str('cross')} **${n.id}** — ${n.connected ? `${n.heartBeatPing ?? n.ping ?? '?'}ms • ${n.stats?.players ?? 0} players` : 'offline'}`);
  say(i, 'note', lines.join('\n') || 'No music nodes are configured.');
}, cat);

add(new SlashCommandBuilder().setName('botinfo').setDescription('About the bot'), (i) => {
  const links = [`[Invite](${inviteUrl(i.client.user.id)})`, supportUrl() && `[Support](${supportUrl()})`].filter(Boolean).join(' • ');
  return send(i, panel({
    title: `${str('mascot')} ${i.client.user.username}`, thumb: i.client.user.displayAvatarURL({ size: 256 }),
    lines: ['A premium music bot with slash and prefix commands, 24/7 mode, playlists, filters and a live web dashboard.', links],
    footer: `v${pkg.version} • discord.js ${djsVersion}`,
  }));
}, cat);

add(new SlashCommandBuilder().setName('invite').setDescription('Get the bot invite link'), (i) => say(i, 'heart', `[Click here to invite me](${inviteUrl(i.client.user.id)})`), cat);
add(new SlashCommandBuilder().setName('support').setDescription('Get the support server link'), (i) =>
  (supportUrl() ? say(i, 'info', `[Join the support server](${supportUrl()})`) : say(i, 'info', 'No support server has been set up yet.', true)), cat);
