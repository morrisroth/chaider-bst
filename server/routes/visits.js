// POST /api/visit        — a public page reports a real visit (see lib/visits.js)
// GET  /api/visit/stats  — numbers for the admin dashboard
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { read, write } = require('../db');
const auth = require('../middleware/auth');
const { withLock } = require('../lib/lock');
const { getClientIp } = require('../lib/clientIp');
const { SECRET } = require('../lib/jwtSecret');
const V = require('../lib/visits');

const FILE = 'visits.json';
let siteHost = '';
try { siteHost = new URL(process.env.APP_URL || '').hostname; } catch {}

const visitLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => res.status(204).end(),
});

router.post('/', visitLimiter, async (req, res) => {
  res.status(204).end(); // the page never waits for, or learns, the outcome
  try {
    const ua = String(req.headers['user-agent'] || '');
    if (V.isBot(ua)) return;
    // Browsers mark their own requests; a script calling from elsewhere won't say same-origin
    const site = req.headers['sec-fetch-site'];
    if (site && site !== 'same-origin') return;
    const page = String(req.body?.p || '');
    if (!V.PAGES.includes(page)) return;
    const day = V.dayKey();
    const entry = {
      day,
      id: V.visitorId(SECRET, day, getClientIp(req), ua),
      page,
      source: V.sourceOf(String(req.body?.r || '').slice(0, 500), siteHost),
    };
    await withLock(FILE, () => write(FILE, V.record(read(FILE), entry)));
  } catch (e) {
    console.error('[visits]', e.message);
  }
});

router.get('/stats', auth, (req, res) => {
  res.json(V.summarize(read(FILE)));
});

module.exports = router;
