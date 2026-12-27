const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { read, write } = require('../db');
const auth = require('../middleware/auth');
const { SECRET, passwordVersion } = require('../lib/jwtSecret');

const issueToken = admin =>
  jwt.sign({ id: admin.id, username: admin.username, pv: passwordVersion(admin) }, SECRET, { expiresIn: '8h' });

const { isWeakPassword, MIN_PASSWORD_LENGTH, LEGACY_DEFAULT_PASSWORDS } = require('../lib/adminSeed');

// Slow down password guessing: 10 failed attempts per IP per 15 minutes
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'יותר מדי ניסיונות התחברות. נסו שוב בעוד 15 דקות.' }
});

router.post('/login', loginLimiter, (req, res) => {
  const { username, password } = req.body || {};
  const admins = read('admins.json');
  const admin = admins.find(a => a.username === username || a.email === username);
  if (!admin || typeof password !== 'string' || !bcrypt.compareSync(password, admin.password_hash))
    return res.status(401).json({ error: 'שם משתמש או סיסמה שגויים' });
  res.json({ token: issueToken(admin), username: admin.username });
});

// Lets the admin panel warn while a generated or old default password is in use
router.get('/me', auth, (req, res) => {
  const admin = read('admins.json').find(a => a.id === req.admin.id);
  if (!admin) return res.status(404).json({ error: 'לא נמצא' });
  res.json({ username: admin.username, weakPassword: isWeakPassword(admin) });
});

router.post('/change-password', auth, (req, res) => {
  const { current, newPass } = req.body || {};
  if (typeof newPass !== 'string' || newPass.length < MIN_PASSWORD_LENGTH)
    return res.status(400).json({ error: `הסיסמה החדשה חייבת להכיל לפחות ${MIN_PASSWORD_LENGTH} תווים` });
  if (LEGACY_DEFAULT_PASSWORDS.includes(newPass))
    return res.status(400).json({ error: 'לא ניתן להשתמש בסיסמת ברירת המחדל' });
  const admins = read('admins.json');
  const idx = admins.findIndex(a => a.id === req.admin.id);
  if (idx === -1) return res.status(404).json({ error: 'לא נמצא' });
  if (typeof current !== 'string' || !bcrypt.compareSync(current, admins[idx].password_hash))
    // 400, not 401: the panel treats 401 as "session expired" and logs out
    return res.status(400).json({ error: 'הסיסמה הנוכחית שגויה' });
  admins[idx].password_hash = bcrypt.hashSync(newPass, 10);
  delete admins[idx].must_change_password;
  write('admins.json', admins);
  // Older tokens (other browsers/devices) stop working; this session gets a fresh one
  res.json({ ok: true, token: issueToken(admins[idx]) });
});

module.exports = router;
