import { describe, it, expect } from 'vitest';
process.env.SMTP_FROM = 'chaiderbs@netzach.org.il';
const { resetRecipient, issueResetToken, findByResetToken, clearResetToken, RESET_TTL_MS } = require('../lib/passwordReset');
const { buildPasswordResetMail } = require('../lib/mailer');

describe('password reset tokens', () => {
  it('finds the admin by the emailed token, stores only its hash', () => {
    const admins = [{ username: 'a' }, { username: 'b' }];
    const token = issueResetToken(admins[1], 1000);
    expect(admins[1].reset_token_hash).not.toContain(token);
    expect(findByResetToken(admins, token, 1000 + 60_000)).toBe(1);
  });

  it('rejects expired, wrong, malformed and used tokens', () => {
    const admins = [{ username: 'a' }];
    const token = issueResetToken(admins[0], 1000);
    expect(findByResetToken(admins, token, 1000 + RESET_TTL_MS + 1)).toBe(-1);
    expect(findByResetToken(admins, 'f'.repeat(64), 1000)).toBe(-1);
    expect(findByResetToken(admins, { $ne: null }, 1000)).toBe(-1);
    expect(findByResetToken(admins, '', 1000)).toBe(-1);
    clearResetToken(admins[0]);
    expect(findByResetToken(admins, token, 1000)).toBe(-1);
  });

  it('a new request replaces the older link', () => {
    const admins = [{ username: 'a' }];
    const first = issueResetToken(admins[0], 1000);
    const second = issueResetToken(admins[0], 2000);
    expect(findByResetToken(admins, first, 3000)).toBe(-1);
    expect(findByResetToken(admins, second, 3000)).toBe(0);
  });
});

describe('resetRecipient', () => {
  it("uses the admin's own address, else the school mailbox", () => {
    expect(resetRecipient({ email: 'me@x.org' }, 'school@x.org')).toBe('me@x.org');
    expect(resetRecipient({ email: '' }, 'school@x.org')).toBe('school@x.org');
    expect(resetRecipient({ email: 'not-an-email' }, 'school@x.org')).toBe('school@x.org');
    expect(resetRecipient({}, '')).toBe(null);
  });
});

describe('buildPasswordResetMail', () => {
  it('sends the link from the school mailbox and escapes the username', () => {
    const mail = buildPasswordResetMail({ to: 'a@b.co', username: '<b>x</b>', resetUrl: 'https://site/admin/reset-password?token=abc' });
    expect(mail.to).toBe('a@b.co');
    expect(mail.from.toLowerCase()).toContain('chaiderbs@netzach.org.il');
    expect(mail.html).toContain('https://site/admin/reset-password?token=abc');
    expect(mail.text).toContain('https://site/admin/reset-password?token=abc');
    expect(mail.html).not.toContain('<b>x</b>');
  });
});
