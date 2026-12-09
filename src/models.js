const { Schema, model, models } = require('mongoose');

const GuildSettings = models.GuildSettings || model('GuildSettings', new Schema({
  guildId: { type: String, required: true, unique: true },
  defaultVolume: { type: Number, default: 80, min: 1, max: 100 },
  maxQueue: { type: Number, default: 200, min: 10, max: 1000 },
  djRoleId: { type: String, default: null },
  announceChannelId: { type: String, default: null },
  announceNowPlaying: { type: Boolean, default: true },
  autoplayDefault: { type: Boolean, default: false },
  leaveOnEmpty: { type: Boolean, default: true },
  prefix: { type: String, maxlength: 5 },
  twentyFourSeven: { type: Boolean, default: false },
  vc247: { type: String, default: null },
  text247: { type: String, default: null },
  updatedBy: String,
}, { timestamps: true }));

const trackSchema = new Schema({
  encoded: { type: String, required: true },
  identifier: String,
  title: { type: String, required: true },
  author: String,
  uri: String,
  duration: { type: Number, default: 0 },
  stream: { type: Boolean, default: false },
  seekable: { type: Boolean, default: true },
  artwork: { type: String, default: null },
  sourceName: String,
}, { _id: false });

const playlistSchema = new Schema({
  ownerId: { type: String, required: true, index: true },
  name: { type: String, required: true, maxlength: 40 },
  key: { type: String, required: true }, // lowercase name, used for uniqueness + lookups
  system: { type: String, default: null }, // 'favourites' for the per-user liked songs list
  tracks: { type: [trackSchema], default: [] },
}, { timestamps: true });
playlistSchema.index({ ownerId: 1, key: 1 }, { unique: true });

const Playlist = models.Playlist || model('Playlist', playlistSchema);
const PremiumGuild = models.PremiumGuild || model('PremiumGuild', new Schema({
  guildId: { type: String, required: true, unique: true },
  expiresAt: { type: Date, default: null }, // null = lifetime
  grantedBy: String,
  source: { type: String, default: 'owner' },
}, { timestamps: true }));

const PremiumCode = models.PremiumCode || model('PremiumCode', new Schema({
  code: { type: String, required: true, unique: true },
  days: { type: Number, default: 30 }, // 0 = lifetime
  createdBy: String,
  usedBy: String,
  usedGuildId: String,
  usedAt: Date,
}, { timestamps: true }));

// Global bot state: key 'maintenance' (enabled/reason/since/by) and key 'status' (activity text)
const BotState = models.BotState || model('BotState', new Schema({
  key: { type: String, required: true, unique: true },
  enabled: { type: Boolean, default: false },
  reason: String,
  text: String,
  since: Date,
  by: String,
}, { timestamps: true }));

const blacklistSchema = new Schema({
  type: { type: String, enum: ['user', 'guild'], required: true },
  targetId: { type: String, required: true },
  reason: String,
  by: String,
}, { timestamps: true });
blacklistSchema.index({ type: 1, targetId: 1 }, { unique: true });
const Blacklist = models.Blacklist || model('Blacklist', blacklistSchema);

const PlayHistory = models.PlayHistory || model('PlayHistory', new Schema({
  guildId: { type: String, required: true, index: true },
  encoded: String, identifier: String, title: String, author: String, uri: String,
  duration: Number, stream: Boolean, seekable: Boolean, artwork: String, sourceName: String, requesterId: String,
  at: { type: Date, default: Date.now, index: { expires: '30d' } },
}));

module.exports = { GuildSettings, Playlist, PremiumGuild, PremiumCode, BotState, Blacklist, PlayHistory };
