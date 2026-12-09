const fs = require('fs');
const path = require('path');
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits: P, AttachmentBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, UserSelectMenuBuilder, MessageFlags,
} = require('discord.js');
const { vcPanelCard } = require('./cards');
const { str, btn } = require('./emojis');
const { line, payload, panel: card } = require('./ui');

const EPH = MessageFlags.Ephemeral;
const DIR = path.join(__dirname, '../data/vc');
fs.mkdirSync(DIR, { recursive: true });
// One file per guild so shards never race on the same data
const get = (g) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, `${g}.json`), 'utf8')); } catch { return null; } };
const save = (g, d) => fs.writeFileSync(path.join(DIR, `${g}.json`), JSON.stringify(d, null, 2));

const B = (id, label, emoji, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setEmoji(btn(emoji)).setStyle(style);

function panelRows() {
  return [
    new ActionRowBuilder().addComponents(
      B('vc_lock', 'Lock', 'lock'), B('vc_unlock', 'Unlock', 'unlock'), B('vc_hide', 'Hide', 'eyeoff'),
      B('vc_unhide', 'Unhide', 'eye'), B('vc_rename', 'Rename', 'pencil')),
    new ActionRowBuilder().addComponents(
      B('vc_limit', 'Limit', 'users'), B('vc_kick', 'Kick', 'cross', ButtonStyle.Danger),
      B('vc_transfer', 'Transfer', 'loop'), B('vc_claim', 'Claim', 'crown', ButtonStyle.Success),
      B('vc_delete', 'Delete', 'trash', ButtonStyle.Danger)),
  ];
}

// ---------- /vcsetup ----------
async function setup(i) {
  await i.deferReply({ flags: EPH });
  try {
    const guild = i.guild;
    const category = await guild.channels.create({ name: 'Custom VC', type: ChannelType.GuildCategory });
    const join = await guild.channels.create({ name: 'Join to Create', type: ChannelType.GuildVoice, parent: category.id });
    const panel = await guild.channels.create({
      name: 'vc-panel', type: ChannelType.GuildText, parent: category.id,
      permissionOverwrites: [{ id: guild.id, deny: [P.SendMessages] }],
    });
    const png = await vcPanelCard();
    await panel.send(payload(card({ image: 'attachment://vcpanel.png', rows: panelRows() }), { files: [new AttachmentBuilder(png, { name: 'vcpanel.png' })] }));
    save(guild.id, { category: category.id, join: join.id, panel: panel.id, channels: {} });
    await i.editReply(line(`${str('check')} Setup complete! Join ${join} to create your own VC — the control panel is in ${panel}.`));
  } catch (e) {
    console.error(e);
    await i.editReply(line(`${str('cross')} Setup failed — I need the **Manage Channels** permission.`));
  }
}

// ---------- temp VC create / delete ----------
const cooldown = new Map();
async function voiceUpdate(oldS, newS) {
  const guild = newS.guild;
  const cfg = get(guild.id);
  if (!cfg) return;

  if (newS.channelId === cfg.join && newS.member && !newS.member.user.bot) {
    if (Date.now() - (cooldown.get(newS.id) ?? 0) < 5000) return newS.disconnect().catch(() => {});
    cooldown.set(newS.id, Date.now());
    try {
      const ch = await guild.channels.create({
        name: `${newS.member.displayName}'s VC`.slice(0, 100),
        type: ChannelType.GuildVoice, parent: cfg.category,
        permissionOverwrites: [{ id: newS.id, allow: [P.ViewChannel, P.Connect, P.Speak, P.MoveMembers] }],
      });
      await newS.setChannel(ch);
      const fresh = get(guild.id) ?? cfg;
      fresh.channels[ch.id] = newS.id;
      save(guild.id, fresh);
    } catch (e) {
      console.error('vc create', e);
    }
  }

  if (oldS.channelId && cfg.channels[oldS.channelId] && oldS.channel && oldS.channel.members.size === 0) {
    await oldS.channel.delete().catch(() => {});
    const fresh = get(guild.id);
    if (fresh) { delete fresh.channels[oldS.channelId]; save(guild.id, fresh); }
  }
}

// ---------- panel helpers ----------
function context(i) {
  const cfg = get(i.guildId);
  const ch = i.member.voice.channel;
  if (!cfg || !ch || !cfg.channels[ch.id]) return { err: `${str('warn')} Join your custom VC first, then press the button.` };
  return { cfg, ch, owner: cfg.channels[ch.id], isOwner: cfg.channels[ch.id] === i.user.id };
}
const reply = (i, c) => i.reply(line(c, true));
const userPicker = (id, ph) =>
  new ActionRowBuilder().addComponents(new UserSelectMenuBuilder().setCustomId(id).setPlaceholder(ph));
const modal = (id, title, label, ph) =>
  new ModalBuilder().setCustomId(id).setTitle(title).addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('v').setLabel(label).setPlaceholder(ph).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100)));

async function giveOwner(ch, oldId, newId) {
  if (oldId) await ch.permissionOverwrites.delete(oldId).catch(() => {});
  await ch.permissionOverwrites.edit(newId, { ViewChannel: true, Connect: true, Speak: true, MoveMembers: true });
}

// ---------- buttons ----------
async function button(i) {
  const c = context(i);
  if (c.err) return reply(i, c.err);
  const { cfg, ch, owner, isOwner } = c;
  const id = i.customId;

  if (id === 'vc_claim') {
    if (ch.members.has(owner)) return reply(i, `${str('cross')} The owner is still in the VC, so you can't claim it.`);
    await giveOwner(ch, owner, i.user.id);
    cfg.channels[ch.id] = i.user.id; save(i.guildId, cfg);
    return reply(i, `${str('crown')} You are now the owner of this VC!`);
  }
  if (!isOwner) return reply(i, `${str('cross')} Only the VC owner (<@${owner}>) can use this button.`);

  switch (id) {
    case 'vc_lock': await ch.permissionOverwrites.edit(i.guildId, { Connect: false }); return reply(i, `${str('lock')} VC **locked**`);
    case 'vc_unlock': await ch.permissionOverwrites.edit(i.guildId, { Connect: null }); return reply(i, `${str('unlock')} VC **unlocked**`);
    case 'vc_hide': await ch.permissionOverwrites.edit(i.guildId, { ViewChannel: false }); return reply(i, `${str('eyeoff')} VC **hidden**`);
    case 'vc_unhide': await ch.permissionOverwrites.edit(i.guildId, { ViewChannel: null }); return reply(i, `${str('eye')} VC is now **visible**`);
    case 'vc_rename': return i.showModal(modal('vc_rename_modal', 'Rename VC', 'New name', 'e.g. Chill Zone'));
    case 'vc_limit': return i.showModal(modal('vc_limit_modal', 'User Limit', 'Limit (0-99, 0 = unlimited)', '5'));
    case 'vc_kick': return i.reply(payload(card({ lines: `${str('cross')} Who do you want to kick?`, rows: [userPicker('vc_kick_sel', 'Choose a member')] }), { eph: true }));
    case 'vc_transfer': return i.reply(payload(card({ lines: `${str('crown')} Who should get ownership?`, rows: [userPicker('vc_transfer_sel', 'Choose a member')] }), { eph: true }));
    case 'vc_delete':
      delete cfg.channels[ch.id]; save(i.guildId, cfg);
      await reply(i, `${str('trash')} Deleting this VC...`);
      return ch.delete().catch(() => {});
  }
}

async function modalSubmit(i) {
  const c = context(i);
  if (c.err) return reply(i, c.err);
  if (!c.isOwner) return reply(i, `${str('cross')} Only the owner can do this.`);
  const v = i.fields.getTextInputValue('v').trim();
  if (i.customId === 'vc_rename_modal') {
    await c.ch.setName(v.slice(0, 100)).catch(() => {});
    return reply(i, `${str('pencil')} Name set to **${v}** (Discord limits renames to 2 per 10 minutes)`);
  }
  const n = parseInt(v, 10);
  if (isNaN(n) || n < 0 || n > 99) return reply(i, `${str('cross')} Enter a number between 0 and 99.`);
  await c.ch.setUserLimit(n);
  return reply(i, `${str('users')} Limit: **${n === 0 ? 'Unlimited' : n}**`);
}

async function select(i) {
  const c = context(i);
  if (c.err) return i.update(line(c.err));
  if (!c.isOwner) return i.update(line(`${str('cross')} Only the owner can do this.`));
  const target = i.values[0];
  if (target === i.user.id) return i.update(line(`${str('cross')} You can't do that to yourself!`));

  if (i.customId === 'vc_kick_sel') {
    const m = c.ch.members.get(target);
    if (!m) return i.update(line(`${str('cross')} That member isn't in your VC.`));
    await m.voice.disconnect().catch(() => {});
    return i.update(line(`${str('cross')} Kicked <@${target}>`));
  }
  if (i.customId === 'vc_transfer_sel') {
    if (!c.ch.members.has(target)) return i.update(line(`${str('cross')} That member must be in your VC.`));
    await giveOwner(c.ch, i.user.id, target);
    c.cfg.channels[c.ch.id] = target; save(i.guildId, c.cfg);
    return i.update(line(`${str('crown')} Ownership transferred to <@${target}>`));
  }
}

module.exports = { setup, voiceUpdate, button, modalSubmit, select };
