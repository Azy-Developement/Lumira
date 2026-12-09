// Prefix commands (!play etc). Reuses the slash command handlers through a small interaction-like wrapper.
const ALIASES = {
  p: 'play', pn: 'playnext', sr: 'search', s: 'skip', next: 'skip', n: 'skip', st: 'skipto', jump: 'skipto', prev: 'previous', back: 'previous',
  q: 'queue', np: 'nowplaying', now: 'nowplaying', vol: 'volume', v: 'volume', l: 'loop', repeat: 'loop', ap: 'autoplay', sh: 'shuffle',
  pl: 'playlist', playlists: 'playlist', fav: 'favourite', favorite: 'favourite', like: 'favourite', dc: 'leave', disconnect: 'leave', end: 'stop', connect: 'join', summon: 'join', h: 'help', commands: 'help', unpause: 'resume', bb: 'bassboost', bass: 'bassboost',
  nc: 'nightcore', vw: 'vaporwave', cf: 'clearfilters', resetfilters: 'clearfilters', ff: 'forward', rw: 'rewind', rp: 'replay', restart: 'replay',
  dedupe: 'removedupes', info: 'botinfo', av: 'avatar', si: 'serverinfo', ui: 'userinfo', sp: 'spotify', '24/7': '247', twentyfourseven: '247',
};
const SLASH_ONLY = new Set(['vcsetup']);
const T = { SUB: 1, STRING: 3, INTEGER: 4, BOOLEAN: 5, USER: 6, CHANNEL: 7, ROLE: 8, NUMBER: 10 };
const REF = { [T.USER]: 'user', [T.CHANNEL]: 'channel', [T.ROLE]: 'role' };
const YES = new Set(['on', 'true', 'yes', 'enable', 'enabled', '1']), NO = new Set(['off', 'false', 'no', 'disable', 'disabled', '0']);

/** Maps positional args onto the slash command's option definition. Returns {values, sub} or {error}. */
function parse(def, args, prefix) {
  args = [...args];
  let opts = def.options ?? [];
  let sub = null;
  let usage = `${prefix}${def.name}`;
  if (opts[0]?.type === T.SUB) {
    const names = opts.map((o) => o.name).join('|');
    sub = args.shift()?.toLowerCase();
    const s = opts.find((o) => o.name === sub);
    if (!s) return { error: `Usage: \`${prefix}${def.name} <${names}> ...\`` };
    opts = s.options ?? [];
    usage += ` ${sub}`;
  }
  const values = {};
  for (let k = 0; k < opts.length; k++) {
    const o = opts[k];
    const last = k === opts.length - 1;
    const raw = o.type === T.STRING && last ? args.splice(0).join(' ') : args.shift();
    usage += o.required ? ` <${o.name}>` : ` [${o.name}]`;
    if (raw == null || raw === '') {
      if (o.required) return { error: `Usage: \`${usage}\`${o.choices ? `  (${o.choices.map((c) => c.value).join(' / ')})` : ''}` };
      continue;
    }
    if (o.choices) {
      const c = o.choices.find((x) => String(x.value).toLowerCase() === raw.toLowerCase() || String(x.name).toLowerCase() === raw.toLowerCase());
      if (!c) return { error: `Options for \`${o.name}\`: ${o.choices.map((x) => `\`${x.value}\``).join(', ')}` };
      values[o.name] = c.value;
    } else if (o.type === T.INTEGER || o.type === T.NUMBER) {
      const n = o.type === T.INTEGER ? parseInt(raw, 10) : parseFloat(raw);
      if (!Number.isFinite(n)) return { error: `\`${o.name}\` must be a number. Usage: \`${usage}\`` };
      values[o.name] = Math.min(o.max_value ?? n, Math.max(o.min_value ?? n, n));
    } else if (o.type === T.BOOLEAN) {
      const v = raw.toLowerCase();
      if (!YES.has(v) && !NO.has(v)) return { error: `\`${o.name}\` must be \`on\` or \`off\`. Usage: \`${usage}\`` };
      values[o.name] = YES.has(v);
    } else if (REF[o.type]) {
      values[o.name] = { kind: REF[o.type], id: raw.match(/\d{15,25}/)?.[0] ?? null, raw, required: !!o.required };
    } else values[o.name] = raw;
  }
  return { values, sub };
}

/** Turns {kind,id} placeholders into real User / Role / Channel objects. */
async function resolve(msg, values) {
  for (const [k, v] of Object.entries(values)) {
    if (!v || typeof v !== 'object' || !v.kind) continue;
    const low = v.raw.toLowerCase();
    let obj = null;
    if (v.kind === 'user') obj = v.id ? await msg.client.users.fetch(v.id).catch(() => null) : null;
    if (v.kind === 'role') obj = (v.id && msg.guild.roles.cache.get(v.id)) || msg.guild.roles.cache.find((r) => r.name.toLowerCase() === low) || null;
    if (v.kind === 'channel') obj = (v.id && msg.guild.channels.cache.get(v.id)) || msg.guild.channels.cache.find((c) => c.name.toLowerCase() === low) || null;
    if (!obj && v.required) return `I couldn't find that ${v.kind}.`;
    values[k] = obj;
  }
  return null;
}

/** Looks enough like a ChatInputCommandInteraction for our command handlers. */
class Ctx {
  constructor(msg, commandName, values, sub) {
    this.message = msg; this.commandName = commandName;
    this.client = msg.client; this.guild = msg.guild; this.guildId = msg.guild.id; this.member = msg.member;
    this.user = msg.author; this.channel = msg.channel; this.channelId = msg.channel.id;
    this.deferred = false; this.replied = false; this._m = null;
    const get = (n) => values[n] ?? null;
    this.options = { getString: get, getInteger: get, getNumber: get, getBoolean: get, getUser: get, getRole: get, getChannel: get, getSubcommand: () => sub };
  }
  isChatInputCommand() { return true; }
  _body(x) {
    const { flags, ephemeral, ...rest } = typeof x === 'string' ? { content: x } : x; // ephemeral doesn't exist for messages
    const v2 = typeof flags === 'number' && (flags & 32768) ? { flags: 32768 } : {}; // keep Components V2
    return { ...rest, ...v2, allowedMentions: { parse: [], repliedUser: false } };
  }
  async _send(x) {
    const body = this._body(x);
    return this.message.reply(body).catch(() => this.channel.send(body));
  }
  async reply(x) { this.replied = true; this._m = await this._send(x); return this._m; }
  followUp(x) { return this.reply(x); }
  async deferReply() { this.deferred = true; this.channel.sendTyping().catch(() => {}); }
  async editReply(x) {
    if (this._m) return this._m.edit(this._body(x));
    this._m = await this._send(x);
    return this._m;
  }
  async fetchReply() { return this._m; }
}

const ui = require('./ui');
const noticed = new Map();
const pinged = new Map();

/** Someone pinged the bot: say hi, show the prefix and a way into the help menu. */
async function pingReply(msg, cfg) {
  if (!msg.channel.permissionsFor(msg.guild.members.me)?.has('SendMessages')) return;
  if (await require('./botstate').gate(msg.client, msg.author.id, msg.guild.id)) return;
  if (Date.now() - (pinged.get(msg.channel.id) ?? 0) < 5000) return; // no spam
  pinged.set(msg.channel.id, Date.now());
  const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
  const { str, btn } = require('./emojis');
  const { inviteUrl } = require('./links');
  const rows = [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`help:open:x:${msg.author.id}`).setLabel('Help menu').setEmoji(btn('note')).setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setLabel('Invite me').setEmoji(btn('heart')).setStyle(ButtonStyle.Link).setURL(inviteUrl(msg.client.user.id)))];
  const card = ui.panel({
    title: `${str('mascot')} Hey ${msg.member?.displayName ?? msg.author.username}!`,
    thumb: msg.client.user.displayAvatarURL({ size: 128 }),
    lines: [`My prefix here is \`${cfg.prefix}\` — try \`${cfg.prefix}play\` or \`/play\`.`, `-# ${cfg.prefix}help or /help shows everything I can do`],
    rows,
  });
  await msg.reply({ ...ui.payload(card), allowedMentions: { repliedUser: false } }).catch(() => {});
}
async function handle(msg) {
  if (msg.author.bot || !msg.guild || !msg.content) return;
  const settings = require('./settings');
  const cfg = await settings.get(msg.guild.id);
  const id = msg.client.user.id;
  let rest;
  let viaMention = false;
  const text = msg.content;
  const mentioned = text.includes(`<@${id}>`) || text.includes(`<@!${id}>`);
  if (text.toLowerCase().startsWith(cfg.prefix.toLowerCase())) rest = text.slice(cfg.prefix.length); // "L play" works for prefix "l"
  else if (text.startsWith(`<@${id}>`) || text.startsWith(`<@!${id}>`)) { rest = text.slice(text.indexOf('>') + 1); viaMention = true; }
  else if (mentioned) return pingReply(msg, cfg); // pinged somewhere in a sentence
  else return;
  if (!msg.channel.permissionsFor(msg.guild.members.me)?.has('SendMessages')) return;
  const args = rest.trim().split(/\s+/).filter(Boolean);
  const word = args.shift()?.toLowerCase();
  if (!word) return viaMention ? pingReply(msg, cfg) : undefined;
  const name = ALIASES[word] ?? word;
  const cmd = SLASH_ONLY.has(name) ? null : require('./commands').get(name);
  if (!cmd) return viaMention ? pingReply(msg, cfg) : undefined;
  const block = await require('./botstate').gate(msg.client, msg.author.id, msg.guild.id);
  if (block) { // owners pass; everyone else gets a notice at most once a minute
    if (Date.now() - (noticed.get(msg.author.id) ?? 0) > 60_000) { noticed.set(msg.author.id, Date.now()); msg.reply({ ...ui.blockPayload(block), flags: ui.V2, allowedMentions: { repliedUser: false } }).catch(() => {}); }
    return;
  }
  const parsed = parse(cmd.data.toJSON(), args, cfg.prefix);
  const err = parsed.error ?? await resolve(msg, parsed.values ?? {});
  if (err) return void msg.reply({ ...ui.note('cross', err), allowedMentions: { repliedUser: false } }).catch(() => {});
  const ctx = new Ctx(msg, name, parsed.values, parsed.sub);
  try { await cmd.run(ctx); } catch (e) {
    console.error('[prefix]', name, e);
    ctx.reply(ui.eph('cross', 'Something went wrong, please try again.')).catch(() => {});
  }
}

module.exports = { handle, parse, ALIASES };
