// Premium-style help menu: mode picker -> dropdown or button navigation, with a banner and per-category pages.
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, AttachmentBuilder, ContainerBuilder,
  TextDisplayBuilder, SectionBuilder, ThumbnailBuilder, SeparatorBuilder, SeparatorSpacingSize, MediaGalleryBuilder,
  MediaGalleryItemBuilder, MessageFlags,
} = require('discord.js');
const { bannerCard } = require('./cards');
const { btn, str } = require('./emojis');
const { COLOR, panel, send, eph } = require('./ui');
const { inviteUrl, supportUrl } = require('./links');
const settings = require('./settings');

const CATS = [
  { id: 'music', label: 'Music', emoji: 'note' }, { id: 'info', label: 'Info', emoji: 'info' },
  { id: 'filters', label: 'Filters', emoji: 'eq' }, { id: 'utility', label: 'Utility', emoji: 'star' },
  { id: 'setup', label: 'Setup', emoji: 'lock' }, { id: 'playlists', label: 'Playlists', emoji: 'queue' },
  { id: 'favourite', label: 'Favourite', emoji: 'heart' }, { id: 'spotify', label: 'Spotify', emoji: 'autoplay' },
  { id: 'premium', label: 'Premium', emoji: 'crown' },
];
const BANNER = 'help-banner.png';
const V2 = MessageFlags.IsComponentsV2;
const T = (c) => new TextDisplayBuilder().setContent(c);
const S = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
const box = () => new ContainerBuilder().setAccentColor(COLOR);
// Discord allows 4000 characters of text per message in Components V2
const cap = (str_, n) => (str_.length > n ? `${str_.slice(0, n - 2)}…` : str_);
const commands = () => require('./commands');

/** Every invocable command (subcommands count separately), grouped by category. */
function entries() {
  const out = [];
  for (const c of commands().values()) {
    if (c.hidden) continue; // owner tools are not listed
    const def = c.data.toJSON();
    const usage = (opts = []) => opts.map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`)).join(' ');
    if (def.options?.[0]?.type === 1) {
      for (const s of def.options) out.push({ cat: c.category, name: `${def.name} ${s.name}`, usage: usage(s.options), desc: s.description, premium: c.premium });
    } else out.push({ cat: c.category, name: def.name, usage: usage(def.options), desc: def.description.replace(/\s*\(Premium\)$/, ''), premium: c.premium });
  }
  return out;
}

const modeRow = (uid) => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`help:mode:dropdown:${uid}`).setLabel('Dropdown').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId(`help:mode:buttons:${uid}`).setLabel('Buttons').setStyle(ButtonStyle.Secondary));

const modeView = (user) => ({
  flags: V2,
  components: [box()
    .addTextDisplayComponents(T('## Help Menu Selection'), T(`${str('mascot')} Hey ${user}, please select the type of help panel you want to use.\n\n> **Dropdown:** View commands using a selection menu.\n> **Buttons:** View commands using interactive buttons.`))
    .addSeparatorComponents(S())
    .addActionRowComponents(modeRow(user.id))
    .addTextDisplayComponents(T(`-# Requested by ${user.username}`))],
});

const homeText = (user, prefix) => [
  `## ${str('mascot')} Hello ${user.displayName ?? user.username}!`,
  'I am a **Premium Music Bot** that works with prefix and slash commands. You can see my categories below.',
  '',
  `> **Prefix:** \`${prefix}\` (not case sensitive)`,
  `> **Total Commands:** \`${entries().length}\``,
  '',
  '**Command Categories**',
  CATS.map((c) => `> ${str(c.emoji)} ${c.label}`).join('\n'),
].join('\n');

function categoryText(cat, prefix) {
  const list = entries().filter((e) => e.cat === cat.id);
  const lines = list.map((e) => `${e.premium ? `${str('crown')} ` : ''}\`${prefix}${e.name}${e.usage ? ` ${e.usage}` : ''}\` — ${e.desc}`);
  return cap(`## ${str(cat.emoji)} ${cat.label} Commands\n${lines.join('\n') || '_Nothing here yet_'}\n\n-# ${list.length} commands • <> required, [] optional • slash commands work too • ${str('crown')} = Premium`, 3400);
}

function allText() {
  const all = entries();
  const body = CATS.map((c) => {
    const names = all.filter((x) => x.cat === c.id).map((x) => `${x.premium ? str('crown') : ''}\`${x.name}\``).join(' ');
    return names && `**${str(c.emoji)} ${c.label}**\n${names}`;
  }).filter(Boolean).join('\n\n');
  return cap(`## ${str('queue')} All Commands\n${body}\n\n-# Total Commands: ${all.length} • ${str('crown')} = Premium`, 3400);
}

const linkRow = (client) => {
  const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setLabel('Invite me!').setStyle(ButtonStyle.Link).setURL(inviteUrl(client.user.id)).setEmoji(btn('heart')));
  if (supportUrl()) row.addComponents(new ButtonBuilder().setLabel('Support server').setStyle(ButtonStyle.Link).setURL(supportUrl()).setEmoji(btn('info')));
  return row;
};
const selectRow = (uid, current) => new ActionRowBuilder().addComponents(
  new StringSelectMenuBuilder().setCustomId(`help:sel:x:${uid}`).setPlaceholder('Click me to see commands')
    .addOptions([{ label: 'Home', value: 'home', emoji: btn('mascot'), default: current === 'home' },
      ...CATS.map((c) => ({ label: c.label, value: c.id, emoji: btn(c.emoji), default: current === c.id })),
      { label: 'All commands', value: 'all', emoji: btn('queue'), default: current === 'all' }]));
function buttonRows(uid, current) {
  const all = [...CATS.map((c) => ({ id: c.id, label: c.label, emoji: c.emoji })), { id: 'all', label: 'All', emoji: 'queue' }, { id: 'home', label: 'Home', emoji: 'mascot' }]
    .map((c) => new ButtonBuilder().setCustomId(`help:cat:${c.id}:${uid}`).setLabel(c.label).setEmoji(btn(c.emoji))
      .setStyle(c.id === 'home' ? ButtonStyle.Danger : c.id === current ? ButtonStyle.Primary : ButtonStyle.Secondary));
  const rows = [];
  for (let k = 0; k < all.length; k += 5) rows.push(new ActionRowBuilder().addComponents(all.slice(k, k + 5)));
  return rows;
}

async function view({ client, user, prefix, mode, page }) {
  const c = box().addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${BANNER}`)));
  if (page === 'home') {
    c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(T(homeText(user, prefix)))
      .setThumbnailAccessory(new ThumbnailBuilder().setURL(client.user.displayAvatarURL({ size: 256 }))));
  } else c.addTextDisplayComponents(T(page === 'all' ? allText() : categoryText(CATS.find((x) => x.id === page), prefix)));
  c.addSeparatorComponents(S());
  if (mode === 'buttons') c.addActionRowComponents(...buttonRows(user.id, page)); else c.addActionRowComponents(selectRow(user.id, page));
  c.addActionRowComponents(linkRow(client));
  return { flags: V2, components: [c], files: [new AttachmentBuilder(await bannerCard(client.user.username), { name: BANNER })], attachments: [] };
}

/** /help [command] */
async function command(i) {
  const q = i.options.getString('command')?.toLowerCase().trim();
  const prefix = (await settings.get(i.guildId)).prefix;
  if (q) {
    const { ALIASES } = require('./prefix');
    const key = ALIASES[q] ?? q;
    const found = entries().filter((e) => e.name === key || e.name.startsWith(`${key} `));
    if (!found.length) return i.reply(eph('cross', `I don't have a command called \`${q}\`.`));
    const aliases = Object.entries(ALIASES).filter(([, v]) => v === key).map(([k]) => k);
    return send(i, panel({
      title: `${str('info')} ${key}`,
      lines: found.map((e) => `${e.premium ? `${str('crown')} ` : ''}\`${prefix}${e.name}${e.usage ? ` ${e.usage}` : ''}\`\n-# ${e.desc}`),
      footer: aliases.length ? `Aliases: ${aliases.join(', ')}` : 'No aliases',
    }));
  }
  return i.reply(modeView(i.user));
}

/** Buttons / select menus under the help message (customId = help:<kind>:<arg>:<userId>) */
async function interaction(i) {
  const [, kind, arg, uid] = i.customId.split(':');
  if (kind === 'open') return i.reply(modeView(i.user));
  if (i.user.id !== uid) return i.reply(eph('lock', 'This help menu belongs to someone else — run `/help` to get your own.'));
  const prefix = (await settings.get(i.guildId)).prefix;
  const base = { client: i.client, user: i.user, prefix };
  if (kind === 'mode') return i.update(await view({ ...base, mode: arg, page: 'home' }));
  if (kind === 'cat') return i.update(await view({ ...base, mode: 'buttons', page: arg }));
  if (kind === 'sel') return i.update(await view({ ...base, mode: 'dropdown', page: i.values[0] }));
}

module.exports = { command, interaction, entries };
