// Talks to the shards. Every call runs client.dash.<fn>(...) inside the shard that owns the guild.
const { EventEmitter } = require('events');

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

class Bridge extends EventEmitter {
  constructor(manager) {
    super();
    this.manager = manager;
    this.accessCache = new Map();
    this.guildCache = { at: 0, set: new Set() };
    // shards push player state through client.shard.send({ dash: 'state', ... })
    manager.on('shardCreate', (shard) => shard.on('message', (m) => {
      if (m && m.dash === 'state') this.emit('state', m.guildId, m.state);
    }));
  }

  shardFor(guildId) {
    return Number((BigInt(guildId) >> 22n) % BigInt(this.manager.shards.size || 1));
  }

  async call(guildId, fn, ...args) {
    try {
      return await this.manager.broadcastEval(
        (c, ctx) => (c.dash ? c.dash[ctx.fn](...ctx.args) : { ok: false, status: 503, error: 'The bot is still starting.' }),
        { shard: this.shardFor(guildId), context: { fn, args } },
      );
    } catch (e) {
      console.error('[Dashboard] shard call failed:', fn, e.message);
      throw new HttpError(503, 'The bot is not reachable right now. Try again in a moment.');
    }
  }

  /** Same as call(), for client.dash.exec / search which return {ok,...} */
  async result(guildId, fn, ...args) {
    const r = await this.call(guildId, fn, ...args);
    if (r && r.ok === false) throw new HttpError(r.status ?? 500, r.error ?? 'Request failed.');
    return r;
  }

  async access(guildId, userId) {
    const key = `${guildId}:${userId}`;
    const hit = this.accessCache.get(key);
    if (hit && Date.now() - hit.at < 15_000) return hit.v;
    const v = await this.call(guildId, 'access', guildId, userId);
    this.accessCache.set(key, { at: Date.now(), v });
    if (this.accessCache.size > 5000) this.accessCache.clear();
    return v;
  }

  /** guildId -> { title, artwork, paused, listeners } for every active player (cached a few seconds) */
  async playing() {
    if (this.playCache && Date.now() - this.playCache.at < 4000) return this.playCache.map;
    try {
      const all = (await this.manager.broadcastEval((c) => (c.dash ? c.dash.playing() : []))).flat();
      this.playCache = { at: Date.now(), map: new Map(all.map((p) => [p.guildId, p])) };
    } catch { this.playCache = { at: Date.now(), map: new Map() }; }
    return this.playCache.map;
  }

  async botGuilds() {
    if (Date.now() - this.guildCache.at < 30_000) return this.guildCache.set;
    try {
      const all = await this.manager.broadcastEval((c) => [...c.guilds.cache.keys()]);
      this.guildCache = { at: Date.now(), set: new Set(all.flat()) };
      return this.guildCache.set;
    } catch { throw new HttpError(503, 'The bot is not reachable right now. Try again in a moment.'); }
  }
}
module.exports = { Bridge, HttpError };
