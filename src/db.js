const mongoose = require('mongoose');

mongoose.set('bufferTimeoutMS', 4000);
let started = false;

/** Connects once per process and keeps retrying until MongoDB is reachable. Never rejects. */
async function connect() {
  if (started) return;
  started = true;
  const uri = process.env.MONGODB_URI;
  if (!uri) { console.error('[DB] MONGODB_URI missing — settings/playlists will use defaults / fail'); return; }
  for (;;) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
      console.log('[DB] connected');
      return;
    } catch (e) {
      console.error(`[DB] connection failed (${e.message}), retrying in 5s`);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}
module.exports = { connect };
