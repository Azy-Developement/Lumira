const { isValidObjectId } = require('mongoose');
const { Playlist } = require('./models');
const { UserError } = require('./errors');
const { prettySource } = require('./util');

const LIMITS = { lists: 25, tracks: 200 };
const notFound = () => new UserError('Playlist not found.', 404);
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

/** Flat track shape used by the DB, the dashboard and the shards. */
function sanitizeTrack(t) {
  const encoded = t?.encoded ?? t?.id; // dashboard tracks use `id` for the encoded string
  if (typeof encoded !== 'string' || !encoded || encoded.length > 4000 || typeof t.title !== 'string')
    throw new UserError('Invalid track.');
  return {
    encoded, identifier: str(t.identifier, 200), title: str(t.title, 300) || 'Unknown',
    author: str(t.author, 200) || 'Unknown', uri: str(t.uri, 500), duration: Math.max(0, Math.floor(Number(t.duration) || 0)),
    stream: !!t.stream, seekable: t.seekable !== false, artwork: str(t.artwork, 500) || null, sourceName: str(t.sourceName, 40),
  };
}
const fromLavalink = (t) => sanitizeTrack({
  encoded: t.encoded, identifier: t.info.identifier, title: t.info.title, author: t.info.author, uri: t.info.uri,
  duration: t.info.isStream ? 0 : t.info.duration, stream: t.info.isStream, seekable: t.info.isSeekable,
  artwork: t.info.artworkUrl, sourceName: t.info.sourceName,
});
/** Flat track -> object lavalink-client accepts in queue.add() */
const toLavalink = (s, requester) => ({
  encoded: s.encoded,
  info: {
    identifier: s.identifier, title: s.title, author: s.author, duration: s.duration, artworkUrl: s.artwork, uri: s.uri,
    sourceName: s.sourceName, isStream: s.stream, isSeekable: s.seekable, position: 0, isrc: null,
  },
  pluginInfo: {}, requester,
});

const cleanName = (n) => {
  const s = String(n ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!s) throw new UserError('Give the playlist a name.');
  return s;
};
const dup = (e) => (e?.code === 11000 ? new UserError('You already have a playlist with that name.', 409) : e);

const serialize = (d) => ({
  id: String(d._id), name: d.name, system: d.system ?? null, updatedAt: d.updatedAt,
  tracks: (d.tracks ?? []).map((t) => ({ ...t, id: t.encoded, source: prettySource(t.sourceName) })),
});

const list = (ownerId) => Playlist.aggregate([
  { $match: { ownerId } }, { $sort: { updatedAt: -1 } },
  { $project: { name: 1, system: 1, updatedAt: 1, count: { $size: '$tracks' }, cover: { $arrayElemAt: ['$tracks.artwork', 0] } } },
]);

async function get(ownerId, id) {
  if (!isValidObjectId(id)) throw notFound();
  const d = await Playlist.findOne({ _id: id, ownerId }).lean();
  if (!d) throw notFound();
  return d;
}
async function getByName(ownerId, name) {
  const d = await Playlist.findOne({ ownerId, key: cleanName(name).toLowerCase() }).lean();
  if (!d) throw notFound();
  return d;
}
async function create(ownerId, name, tracks = []) {
  name = cleanName(name);
  if ((await Playlist.countDocuments({ ownerId })) >= LIMITS.lists)
    throw new UserError(`You can have up to ${LIMITS.lists} playlists.`);
  try {
    const d = await Playlist.create({ ownerId, name, key: name.toLowerCase(), tracks: tracks.slice(0, LIMITS.tracks).map(sanitizeTrack) });
    return d.toObject();
  } catch (e) { throw dup(e); }
}
async function rename(ownerId, id, name) {
  if ((await get(ownerId, id)).system) throw new UserError('Your Favourites list cannot be renamed.');
  name = cleanName(name);
  try {
    const r = await Playlist.updateOne({ _id: (await get(ownerId, id))._id, ownerId }, { $set: { name, key: name.toLowerCase() } });
    return r.matchedCount > 0;
  } catch (e) { throw dup(e); }
}
async function remove(ownerId, id) {
  const d = await get(ownerId, id);
  if (d.system) throw new UserError('Your Favourites list cannot be deleted. Use /favourite clear instead.');
  await Playlist.deleteOne({ _id: d._id, ownerId });
}
async function addTracks(ownerId, id, tracks) {
  const d = await get(ownerId, id);
  const add = tracks.map(sanitizeTrack);
  if (d.tracks.length + add.length > LIMITS.tracks)
    throw new UserError(`A playlist holds up to ${LIMITS.tracks} tracks.`);
  await Playlist.updateOne({ _id: d._id, ownerId }, { $push: { tracks: { $each: add } } });
  return add.length;
}
async function removeTrack(ownerId, id, index, encoded) {
  const d = await get(ownerId, id);
  if (!Number.isInteger(index) || d.tracks[index]?.encoded !== encoded) throw new UserError('Playlist changed, refresh and try again.', 409);
  d.tracks.splice(index, 1);
  await Playlist.updateOne({ _id: d._id, ownerId }, { $set: { tracks: d.tracks } });
}

/** The per-user liked-songs list, created on first use. */
async function favourites(ownerId) {
  const find = () => Playlist.findOne({ ownerId, system: 'favourites' }).lean();
  let d = await find();
  if (!d) {
    try { d = (await Playlist.create({ ownerId, name: 'Favourites', key: 'favourites', system: 'favourites', tracks: [] })).toObject(); }
    catch (e) { d = await find(); if (!d) throw e; }
  }
  return d;
}
async function setTracks(ownerId, id, tracks) {
  await Playlist.updateOne({ _id: id, ownerId }, { $set: { tracks } });
}

module.exports = { favourites, setTracks, LIMITS, sanitizeTrack, fromLavalink, toLavalink, serialize, list, get, getByName, create, rename, remove, addTracks, removeTrack };
