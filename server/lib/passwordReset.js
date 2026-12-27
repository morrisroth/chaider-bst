// "Forgot password" tokens for admins. The link emailed to the admin carries
// a random token; only its hash is stored (like the password itself), it
// expires after RESET_TTL_MS and works once.
const { generateToken, hashToken } = require('./signToken');

const RESET_TTL_MS = 30 * 60 * 1000; // 30 minutes

const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

// Where the reset link goes: the admin's own address, or the school mailbox
// (the one the site sends from) when the account has no usable address.
function resetRecipient(admin, fallback) {
  const own = String(admin.email || '').trim();
  if (EMAIL_RE.test(own)) return own;
  return EMAIL_RE.test(String(fallback || '')) ? fallback : null;
}

// Adds a fresh token to the admin record (replacing any older one) and
// returns the plain token for the email link.
function issueResetToken(admin, now = Date.now()) {
  const token = generateToken();
  admin.reset_token_hash = hashToken(token);
  admin.reset_expires = now + RESET_TTL_MS;
  return token;
}

// Index of the admin the token belongs to, or -1 if it's unknown or expired.
function findByResetToken(admins, token, now = Date.now()) {
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return -1;
  const h = hashToken(token);
  return admins.findIndex(a => a.reset_token_hash === h && Number(a.reset_expires) > now);
}

function clearResetToken(admin) {
  delete admin.reset_token_hash;
  delete admin.reset_expires;
}

module.exports = { RESET_TTL_MS, resetRecipient, issueResetToken, findByResetToken, clearResetToken };
