// Every message the bot sends is a Components V2 container with custom emojis: one look, minimal and clean.
const {
  ContainerBuilder, TextDisplayBuilder, SectionBuilder, ThumbnailBuilder, SeparatorBuilder, SeparatorSpacingSize,
  MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags,
} = require('discord.js');
const { str } = require('./emojis');
const { fmt } = require('./util');

const COLOR = 0x8b6fd6;
const EPH = MessageFlags.Ephemeral;
const V2 = MessageFlags.IsComponentsV2;

const txt = (s) => new TextDisplayBuilder().setContent(s);
const sep = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
const gallery = (url) => new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(url));
const cap = (s, n = 3500) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Builds a container. title -> "## title", lines -> body, thumb -> small image on the right,
 * image -> wide image (URL or attachment://), footer -> small grey text, rows -> action rows (buttons / menus).
 */
function panel({ title, lines = [], thumb, image, footer, rows = [], color = COLOR } = {}) {
  const c = new ContainerBuilder().setAccentColor(color);
  const body = cap([title && `## ${title}`, ...[].concat(lines)].filter(Boolean).join('\n'));
  if (body && thumb) c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(txt(body)).setThumbnailAccessory(new ThumbnailBuilder().setURL(thumb)));
  else if (body) c.addTextDisplayComponents(txt(body));
  if (image) c.addMediaGalleryComponents(gallery(image));
  if (footer) c.addTextDisplayComponents(txt(`-# ${footer}`));
  if (rows.length) c.addSeparatorComponents(sep()).addActionRowComponents(...rows);
  return c;
}

/** Message payload for a container. eph only applies to new replies (edits can't change it). */
const payload = (c, { eph = false, files } = {}) => ({
  flags: V2 | (eph ? EPH : 0), components: [c], ...(files ? { files, attachments: [] } : {}),
});
const line = (text, eph = false) => payload(panel({ lines: text }), { eph });
const note = (emoji, text) => line(`${str(emoji)} ${text}`);       // for edits / channel sends
const eph = (emoji, text) => line(`${str(emoji)} ${text}`, true);   // ephemeral reply / follow-up

/** Reply, or edit the deferred / existing reply. */
function send(i, container, opts = {}) {
  const edit = i.deferred || i.replied;
  return edit ? i.editReply(payload(container, { ...opts, eph: false })) : i.reply(payload(container, opts));
}
const say = (i, emoji, text, ephemeral = false) => send(i, panel({ lines: `${str(emoji)} ${text}` }), { eph: ephemeral });

/** Result card after tracks were queued. r = result of playback.enqueue / addTracks */
function addedPanel(r) {
  const first = r.tracks[0];
  const head = `**${str('check')} ${r.wasEmpty && r.tracks.length === 1 ? 'Now playing' : 'Added to the queue'}**`;
  if (r.isList || r.tracks.length > 1) {
    return panel({ thumb: r.playlist?.thumbnail ?? first.info.artworkUrl ?? undefined, lines: [head, `${str('queue')} **${r.playlist?.title ?? r.title ?? 'Playlist'}**`, `-# ${r.tracks.length} tracks`] });
  }
  const meta = [first.info.author, first.info.isStream ? 'LIVE' : fmt(first.info.duration), !r.wasEmpty && `#${r.position} in queue`].filter(Boolean).join(' • ');
  return panel({ thumb: first.info.artworkUrl ?? undefined, lines: [head, `[${first.info.title.slice(0, 120)}](${first.info.uri})`, `-# ${meta}`] });
}

/** Maintenance / blacklist notice (see botstate.gate) */
const blockPayload = (b) => payload(panel({ title: `${str(b.emoji)} ${b.title}`, lines: b.text, footer: b.footer }), { eph: true });

module.exports = { COLOR, EPH, V2, txt, sep, gallery, panel, payload, line, note, eph, send, say, addedPanel, blockPayload };
