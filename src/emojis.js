const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, '../data/emojis.json');

// Falls back to unicode when the custom emojis have not been uploaded yet
const FALLBACK = {
  check: '✅', cross: '❌', info: 'ℹ️', warn: '⚠️', star: '⭐', loading: '⏳', play: '▶️', pause: '⏸️',
  stop: '⏹️', next: '⏭️', prev: '⏮️', shuffle: '🔀', loop: '🔁', voldown: '🔉', volup: '🔊',
  heart: '💖', like: '🤍', fav: '⭐', autoplay: '🔄', playnext: '⏩', mascot: '🌸',
  lock: '🔒', unlock: '🔓', eye: '👁️', eyeoff: '🙈', pencil: '✏️', users: '👥', crown: '👑',
  trash: '🗑️', queue: '📜', note: '🎵', mute: '🔇', eq: '🎛️',
};

let map = {};
try { map = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { /* unicode fallback */ }

/** For buttons: .setEmoji(btn('play')) */
exports.btn = (n) => (map[n] ? { id: map[n].id, name: n } : FALLBACK[n]);
/** For message / embed text: `${str('check')} Done` */
exports.str = (n) => (map[n] ? `<:${n}:${map[n].id}>` : FALLBACK[n]);
