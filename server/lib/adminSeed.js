// Builds the first admin account, created on a fresh install with no admins.
// Nothing here is hard-coded: the login comes from server/.env
// (ADMIN_EMAIL — the sign-in address, falling back to the school mailbox
// SMTP_FROM / SMTP_USER — plus ADMIN_PASSWORD and an optional display
// name ADMIN_USERNAME). Without ADMIN_PASSWORD a
// random password is generated, printed once to the server log, and the
// admin is asked to change it on first login.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const MIN_PASSWORD_LENGTH = 10;

// The password that older versions seeded and published in the source code.
// Kept only so an account still using it is flagged and can't be set back to it.
const LEGACY_DEFAULT_PASSWORDS = ['admin123'];

function randomPassword() {
  return crypto.randomBytes(12).toString('base64url'); // 16 characters
}

function buildFirstAdmin(env = process.env, generate = randomPassword) {
  const username = (env.ADMIN_USERNAME || 'admin').trim();
  const email = (env.ADMIN_EMAIL || env.SMTP_FROM || env.SMTP_USER || '').trim().toLowerCase();
  if (!email) console.warn('[auth] No ADMIN_EMAIL (or SMTP_FROM) in server/.env — the first admin has no sign-in email; set one with server/scripts/set-admin-password.js --email.');
  let password = env.ADMIN_PASSWORD || '';
  let generated = false;
  if (password && (password.length < MIN_PASSWORD_LENGTH || LEGACY_DEFAULT_PASSWORDS.includes(password))) {
    console.warn(`[auth] ADMIN_PASSWORD in server/.env is too weak (min ${MIN_PASSWORD_LENGTH} characters) — generating a random one instead.`);
    password = '';
  }
  if (!password) {
    password = generate();
    generated = true;
  }
  const admin = {
    id: crypto.randomUUID(),
    username,
    email,
    password_hash: bcrypt.hashSync(password, 10),
  };
  if (generated) admin.must_change_password = true;
  return { admin, password, generated };
}

function isWeakPassword(admin) {
  return Boolean(admin.must_change_password) ||
    LEGACY_DEFAULT_PASSWORDS.some(p => bcrypt.compareSync(p, admin.password_hash));
}

module.exports = { buildFirstAdmin, isWeakPassword, randomPassword, MIN_PASSWORD_LENGTH, LEGACY_DEFAULT_PASSWORDS };
