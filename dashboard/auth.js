const crypto = require('crypto');
const { Router } = require('express');
const discord = require('./discord');

module.exports = (cfg) => {
  const r = Router();
  const regenerate = (req) => new Promise((ok, no) => req.session.regenerate((e) => (e ? no(e) : ok())));

  r.get('/login', (req, res, next) => {
    const state = crypto.randomBytes(16).toString('hex');
    req.session.oauthState = state;
    req.session.save((err) => {
      if (err) return next(err);
      const q = new URLSearchParams({
        client_id: cfg.clientId, response_type: 'code', redirect_uri: cfg.redirectUri, scope: 'identify guilds', state, prompt: 'none',
      });
      res.redirect(`https://discord.com/oauth2/authorize?${q}`);
    });
  });

  r.get('/callback', async (req, res, next) => {
    try {
      const { code, state, error } = req.query;
      if (error) return res.redirect('/?error=denied');
      if (typeof code !== 'string' || !state || state !== req.session.oauthState) {
        console.warn(`[Dashboard] login state mismatch — session cookie ${req.session.oauthState ? 'present but state differs (old tab?)' : 'MISSING'}. Host: ${req.get('host')}, expected: ${new URL(cfg.redirectUri).host}`);
        return res.redirect('/?error=state');
      }
      const token = await discord.exchange(cfg, code);
      const [user, guilds] = await Promise.all([discord.me(token.access_token), discord.guilds(token.access_token)]);
      await regenerate(req); // new session id after login (prevents fixation)
      req.session.user = discord.slimUser(user);
      req.session.token = token.access_token;
      req.session.guilds = discord.slimGuilds(guilds);
      req.session.save((e) => (e ? next(e) : res.redirect('/#/')));
    } catch (e) {
      console.error('[Dashboard] OAuth failed:', e.message);
      res.redirect('/?error=oauth');
    }
  });

  r.post('/logout', (req, res) => req.session.destroy(() => { res.clearCookie('lumira.sid'); res.json({ ok: true }); }));
  return r;
};
