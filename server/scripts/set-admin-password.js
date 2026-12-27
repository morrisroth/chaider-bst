#!/usr/bin/env node
// Set (or reset) an admin's password from the server, e.g. when it's forgotten:
//
//   node server/scripts/set-admin-password.js                 # the only admin
//   node server/scripts/set-admin-password.js me@example.com  # admin by email
//
// Change the sign-in email instead (the password stays as it is):
//   node server/scripts/set-admin-password.js --email new@example.com [current-email]
//
// Asks for the new password without showing it. It can also be piped in:
//   echo 'new-password' | node server/scripts/set-admin-password.js
// Without a password (empty input) a random one is generated and printed.
// Changing the password logs out every other session of that admin.
const bcrypt = require('bcryptjs');
const { read, write } = require('../db');
const { randomPassword, MIN_PASSWORD_LENGTH, LEGACY_DEFAULT_PASSWORDS } = require('../lib/adminSeed');

function askHidden(question) {
  return new Promise(resolve => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) {
      let data = '';
      stdin.setEncoding('utf8');
      stdin.on('data', c => { data += c; });
      stdin.on('end', () => resolve(data.split(/\r?\n/)[0]));
      return;
    }
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let input = '';
    const onData = ch => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        resolve(input);
      } else if (ch === '\u0003') {
        stdout.write('\n');
        process.exit(130);
      } else if (ch === '\u007f' || ch === '\b') {
        input = input.slice(0, -1);
      } else {
        input += ch;
      }
    };
    stdin.on('data', onData);
  });
}

const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const norm = e => String(e || '').trim().toLowerCase();

function pickAdmin(admins, who) {
  if (!who) {
    if (admins.length === 1) return 0;
    console.error(`There are ${admins.length} admins — name one by email: ${admins.map(a => a.email || a.username).join(', ') || '(none)'}`);
    process.exit(1);
  }
  const idx = admins.findIndex(a => norm(a.email) === norm(who) || a.username === who);
  if (idx === -1) {
    console.error(`No admin "${who}". Admins: ${admins.map(a => a.email || a.username).join(', ') || '(none)'}`);
    process.exit(1);
  }
  return idx;
}

(async () => {
  const args = process.argv.slice(2);
  const admins = read('admins.json');

  if (args[0] === '--email') {
    const newEmail = norm(args[1]);
    if (!EMAIL_RE.test(newEmail)) { console.error('Usage: --email new@example.com [current-email]'); process.exit(1); }
    const idx = pickAdmin(admins, args[2]);
    if (admins.some((a, i) => i !== idx && norm(a.email) === newEmail)) { console.error('Another admin already uses that email.'); process.exit(1); }
    admins[idx].email = newEmail;
    write('admins.json', admins);
    console.log(`Sign-in email for "${admins[idx].username}" is now ${newEmail}.`);
    return;
  }

  const idx = pickAdmin(admins, args[0]);

  let password = await askHidden(`New password for "${admins[idx].username}" (empty = generate one): `);
  let generated = false;
  if (!password) {
    password = randomPassword();
    generated = true;
  } else if (password.length < MIN_PASSWORD_LENGTH) {
    console.error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    process.exit(1);
  } else if (LEGACY_DEFAULT_PASSWORDS.includes(password)) {
    console.error('That is the old default password — choose another.');
    process.exit(1);
  }

  admins[idx].password_hash = bcrypt.hashSync(password, 10);
  if (generated) admins[idx].must_change_password = true;
  else delete admins[idx].must_change_password;
  write('admins.json', admins);

  console.log(`Password for "${admins[idx].username}" updated.` + (generated ? ` New password: ${password}` : ''));
  if (generated) console.log('Change it after logging in (Settings → change password).');
})();
