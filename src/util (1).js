exports.fmt = (ms) => {
  if (!ms || ms < 0) return '0:00';
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};
const SOURCES = { youtube: 'YouTube', youtubemusic: 'YT Music', spotify: 'Spotify', soundcloud: 'SoundCloud', applemusic: 'Apple Music', deezer: 'Deezer' };
exports.prettySource = (raw) => SOURCES[raw] ?? raw ?? 'Lavalink';
exports.sourceName = (t) => exports.prettySource(t.info.sourceName);
/** lavalink track -> card data */
exports.cardInfo = (t) => ({
  title: t.info.title, author: t.info.author, duration: t.info.isStream ? 0 : t.info.duration,
  stream: t.info.isStream, thumbnail: t.info.artworkUrl, requester: t.requester?.username ?? 'unknown', source: exports.sourceName(t),
});
