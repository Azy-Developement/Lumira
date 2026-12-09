const { SlashCommandBuilder } = require('discord.js');
const { add } = require('./registry');
const { say, send, panel } = require('../ui');
const { str } = require('../emojis');
const settings = require('../settings');

const cat = { category: 'utility' };
const ts = (d) => `<t:${Math.floor(d / 1000)}:D> (<t:${Math.floor(d / 1000)}:R>)`;
const userOpt = (o) => o.setName('user').setDescription('Defaults to you');

add(new SlashCommandBuilder().setName('avatar').setDescription("Show someone's avatar").addUserOption(userOpt), (i) => {
  const u = i.options.getUser('user') ?? i.user;
  return send(i, panel({ title: `${str('star')} ${u.username}`, image: u.displayAvatarURL({ size: 1024 }) }));
}, cat);

add(new SlashCommandBuilder().setName('serverinfo').setDescription('Information about this server'), (i) => {
  const g = i.guild;
  return send(i, panel({
    title: `${str('users')} ${g.name}`, thumb: g.iconURL() ?? undefined,
    lines: [`**Owner** <@${g.ownerId}> • **Members** \`${g.memberCount}\``, `**Channels** \`${g.channels.cache.size}\` • **Roles** \`${g.roles.cache.size}\` • **Boosts** \`${g.premiumSubscriptionCount ?? 0}\``, `**Created** ${ts(g.createdTimestamp)}`],
  }));
}, cat);

add(new SlashCommandBuilder().setName('userinfo').setDescription('Information about a user').addUserOption(userOpt), async (i) => {
  const u = i.options.getUser('user') ?? i.user;
  const m = i.guild.members.cache.get(u.id) ?? await i.guild.members.fetch(u.id).catch(() => null);
  const lines = [`**ID** \`${u.id}\` • **Bot** ${u.bot ? 'Yes' : 'No'}`, `**Account created** ${ts(u.createdTimestamp)}`];
  if (m) lines.push(`**Joined server** ${ts(m.joinedTimestamp)}`, `**Top role** ${m.roles.highest} • **Roles** \`${m.roles.cache.size - 1}\``);
  return send(i, panel({ title: `${str('users')} ${u.username}`, thumb: u.displayAvatarURL({ size: 256 }), lines }));
}, cat);

add(new SlashCommandBuilder().setName('membercount').setDescription('How many members this server has'), (i) => say(i, 'users', `**${i.guild.name}** has **${i.guild.memberCount}** members`), cat);

add(new SlashCommandBuilder().setName('prefix').setDescription('Show the command prefix for this server'), async (i) => {
  const cfg = await settings.get(i.guildId);
  say(i, 'info', `The prefix here is \`${cfg.prefix}\` (not case sensitive). Slash commands always work too, and admins can change it with \`/setup prefix\`.`);
}, cat);
