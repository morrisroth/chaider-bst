const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { read, write } = require('../db');
const auth = require('../middleware/auth');
const { SECRET, passwordVersion } = require('../lib/jwtSecret');

const normEmail = e => String(e || '').trim().toLowerCase();
const findByEmail = (admins, email) =>
  normEmail(email) ? admins.find(a => normEmail(a.email) === normEmail(email)) : undefined;

const issueToken = admin =>
  jwt.sign({ id: admin.id, username: admin.username, pv: passwordVersion(admin) }, SECRET, { expiresIn: '8h' });

const { isWeakPassword, MIN_PASSWORD_LENGTH, LEGACY_DEFAULT_PASSWORDS } = require('../lib/adminSeed');
const { resetRecipient, issueResetToken, findByResetToken, clearResetToken } = require('../lib/passwordReset');
const { sendPasswordResetEmail, FROM_ADDRESS, APP_URL } = require('../lib/mailer');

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
  const { email, password } = req.body || {};
  // Admins sign in with their email address only (stored in admins.json)
  const admin = findByEmail(read('admins.json'), email);
  if (!admin || typeof password !== 'string' || !bcrypt.compareSync(password, admin.password_hash))
    return res.status(401).json({ error: 'דוא"ל או סיסמה שגויים' });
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
  clearResetToken(admins[idx]);
  write('admins.json', admins);
  // Older tokens (other browsers/devices) stop working; this session gets a fresh one
  res.json({ ok: true, token: issueToken(admins[idx]) });
});

// ── Forgot password: email a one-time reset link ──
// Few requests per IP: each one sends an email from the school's mailbox
const forgotLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'יותר מדי בקשות. נסו שוב בעוד 15 דקות.' }
});

// Same answer whether or not the account exists, so the form can't be used
// to find out admin emails.
const FORGOT_REPLY = { ok: true, message: 'אם החשבון קיים, נשלח אליו קישור לאיפוס הסיסמה. בדקו את תיבת הדוא"ל (וגם את תיקיית הספאם).' };

router.post('/forgot', forgotLimiter, (req, res) => {
  const email = String((req.body || {}).email || '').trim().slice(0, 200);
  if (!email) return res.status(400).json({ error: 'נא להזין כתובת דוא"ל' });
  const admins = read('admins.json');
  const idx = admins.indexOf(findByEmail(admins, email));
  if (idx === -1) return res.json(FORGOT_REPLY);
  const to = resetRecipient(admins[idx], FROM_ADDRESS);
  if (!to) {
    console.warn(`[auth] Password reset for "${admins[idx].username}": no email address to send to`);
    return res.json(FORGOT_REPLY);
  }
  const token = issueResetToken(admins[idx]);
  write('admins.json', admins);
  const resetUrl = `${APP_URL.replace(/\/+$/, '')}/admin/reset-password?token=${token}`;
  sendPasswordResetEmail({ to, username: admins[idx].username, resetUrl })
    .then(() => console.log(`[auth] Password reset link for "${admins[idx].username}" sent to ${to}`))
    .catch(err => console.error(`[auth] Password reset email for "${admins[idx].username}" failed:`, err.message));
  res.json(FORGOT_REPLY);
});

const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'יותר מדי ניסיונות. נסו שוב בעוד 15 דקות.' }
});

router.post('/reset', resetLimiter, (req, res) => {
  const { token, newPass } = req.body || {};
  const admins = read('admins.json');
  const idx = findByResetToken(admins, token);
  if (idx === -1) return res.status(400).json({ error: 'הקישור אינו תקף או שפג תוקפו. בקשו קישור חדש.' });
  if (typeof newPass !== 'string' || newPass.length < MIN_PASSWORD_LENGTH)
    return res.status(400).json({ error: `הסיסמה החדשה חייבת להכיל לפחות ${MIN_PASSWORD_LENGTH} תווים` });
  if (LEGACY_DEFAULT_PASSWORDS.includes(newPass))
    return res.status(400).json({ error: 'לא ניתן להשתמש בסיסמת ברירת המחדל' });
  admins[idx].password_hash = bcrypt.hashSync(newPass, 10);
  delete admins[idx].must_change_password;
  clearResetToken(admins[idx]);
  write('admins.json', admins);
  // New password = new password version, so every older session is logged out
  res.json({ ok: true, token: issueToken(admins[idx]), username: admins[idx].username });
});

module.exports = router;
