import { describe, it, expect, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import { buildFirstAdmin, isWeakPassword } from '../lib/adminSeed.js';

describe('buildFirstAdmin', () => {
  it('uses the login from the environment when the password is strong', () => {
    const { admin, password, generated } = buildFirstAdmin(
      { ADMIN_USERNAME: 'manager', ADMIN_EMAIL: 'a@b.co', ADMIN_PASSWORD: 'a-strong-password' }, () => 'unused');
    expect(admin.username).toBe('manager');
    expect(admin.email).toBe('a@b.co');
    expect(generated).toBe(false);
    expect(password).toBe('a-strong-password');
    expect(bcrypt.compareSync('a-strong-password', admin.password_hash)).toBe(true);
    expect(admin.must_change_password).toBeUndefined();
  });

  it('generates a password and flags it when none is configured', () => {
    const { admin, password, generated } = buildFirstAdmin({}, () => 'generated-pass-123');
    expect(admin.username).toBe('admin');
    expect(generated).toBe(true);
    expect(password).toBe('generated-pass-123');
    expect(bcrypt.compareSync('generated-pass-123', admin.password_hash)).toBe(true);
    expect(admin.must_change_password).toBe(true);
  });

  it('never seeds the old published default or a short password', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const ADMIN_PASSWORD of ['admin123', 'short']) {
      const { admin, generated } = buildFirstAdmin({ ADMIN_PASSWORD }, () => 'generated-pass-123');
      expect(generated).toBe(true);
      expect(bcrypt.compareSync(ADMIN_PASSWORD, admin.password_hash)).toBe(false);
    }
    warn.mockRestore();
  });
});

describe('isWeakPassword', () => {
  it('flags generated passwords and the old default, not a chosen one', () => {
    expect(isWeakPassword({ password_hash: bcrypt.hashSync('x-strong-pass', 4), must_change_password: true })).toBe(true);
    expect(isWeakPassword({ password_hash: bcrypt.hashSync('admin123', 4) })).toBe(true);
    expect(isWeakPassword({ password_hash: bcrypt.hashSync('x-strong-pass', 4) })).toBe(false);
  });
});
