const nodemailer = require('nodemailer');

// The school mailbox, from server/.env only — not written into the code
const FROM_ADDRESS = process.env.SMTP_FROM || process.env.SMTP_USER || '';
const FROM_NAME = 'חיידר בעל שם טוב';
const APP_URL = process.env.APP_URL || 'http://localhost:4000';

let cachedTransporter = null;
function getTransporter() {
  if (cachedTransporter) return cachedTransporter;
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) return null;
  cachedTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
  return cachedTransporter;
}

// Pure builder — kept separate from actual sending so it can be tested
// without a real SMTP connection.
function buildSignedDocumentMail({ to, studentName, documentTitle, pdfBytes, pdfFilename }) {
  const subject = `המסמך החתום שלכם — ${documentTitle}`;
  const html = `
    <div dir="rtl" style="font-family: Arial, Heebo, sans-serif; color:#15282d; line-height:1.7; max-width:520px; margin:0 auto;">
      <div style="text-align:center; margin-bottom:20px;">
        <img src="${APP_URL}/assets/logo.png" alt="חיידר בעל שם טוב" style="height:56px; width:auto;" />
      </div>
      <p style="font-size:16px;">שלום${studentName ? ` וברכה,` : ','}</p>
      <p style="font-size:15px;">
        מצורף בזאת עותק של המסמך <strong>"${documentTitle}"</strong>${studentName ? ` עבור <strong>${studentName}</strong>` : ''},
        לאחר השלמת החתימה האלקטרונית עליו.
      </p>
      <p style="font-size:15px;">מומלץ לשמור את הקובץ המצורף לתיעודכם.</p>
      <p style="font-size:15px;">תודה רבה על שיתוף הפעולה!</p>
      <p style="font-size:15px; margin-top:24px;">
        בברכה,<br />
        <strong>ההנהלה</strong>
      </p>
    </div>
  `;
  const text = `שלום,\n\nמצורף בזאת עותק של המסמך "${documentTitle}"${studentName ? ` עבור ${studentName}` : ''}, לאחר השלמת החתימה האלקטרונית עליו.\n\nמומלץ לשמור את הקובץ המצורף לתיעודכם.\n\nתודה רבה על שיתוף הפעולה!\n\nבברכה,\nההנהלה`;

  return {
    from: `"${FROM_NAME}" <${FROM_ADDRESS}>`,
    to,
    subject,
    html,
    text,
    attachments: [{ filename: pdfFilename, content: pdfBytes, contentType: 'application/pdf' }]
  };
}

// SMTP 4xx codes are transient (e.g. a receiving server rate-limiting a
// burst of sends) — a permanent 5xx rejection (bad address, etc.) won't
// succeed on retry, so only 4xx is worth a second attempt.
function isTransientSmtpError(err) {
  const code = err && err.responseCode;
  return typeof code === 'number' && code >= 400 && code < 500;
}

async function sendWithRetry(mailOptions) {
  const transporter = getTransporter();
  if (!transporter) throw new Error('SMTP not configured (missing SMTP_HOST/SMTP_USER/SMTP_PASS)');
  try {
    await transporter.sendMail(mailOptions);
  } catch (err) {
    if (!isTransientSmtpError(err)) throw err;
    await new Promise(resolve => setTimeout(resolve, 5000));
    await transporter.sendMail(mailOptions);
  }
}

async function sendSignedDocumentEmail(params) {
  await sendWithRetry(buildSignedDocumentMail(params));
}

// Values in the confirmation mails come straight from the public forms.
function escHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const CITY_REGISTRATION_URL = 'https://edu.onecity.co.il/edu-registration-site/intro?customerId=526100';

function wrapHtml(inner) {
  return `
    <div dir="rtl" style="font-family: Arial, Heebo, sans-serif; color:#15282d; line-height:1.7; max-width:520px; margin:0 auto;">
      <div style="text-align:center; margin-bottom:20px;">
        <img src="${APP_URL}/assets/logo.png" alt="חיידר בעל שם טוב" style="height:56px; width:auto;" />
      </div>
      ${inner}
      <p style="font-size:15px; margin-top:24px;">
        בברכה,<br />
        <strong>הנהלת תלמוד תורה בעל שם טוב</strong><br />
        <span style="font-size:13px; color:#5b6b70;">073-3458288${FROM_ADDRESS ? ` · ${FROM_ADDRESS}` : ''}</span>
      </p>
    </div>
  `;
}

// Sent to the parents after the registration form is submitted.
function buildRegistrationConfirmationMail({ to, childName: rawChild, grade: rawGrade }) {
  // Short, so the public form's fields can't be used to carry a message
  const childName = String(rawChild || '').trim().slice(0, 60);
  const grade = String(rawGrade || '').trim().slice(0, 30);
  const needsCity = /גן|א'/.test(grade || '');
  const subject = `קיבלנו את טופס ההרשמה${childName ? ` של ${childName}` : ''}`;
  const html = wrapHtml(`
      <p style="font-size:16px;">שלום וברכה,</p>
      <p style="font-size:15px;">
        טופס ההרשמה${childName ? ` עבור <strong>${escHtml(childName)}</strong>` : ''}${grade ? ` (${escHtml(grade)})` : ''}
        התקבל בהצלחה בתלמוד תורה בעל שם טוב.
      </p>
      <p style="font-size:15px;">ניצור עמכם קשר בימים הקרובים.</p>
      ${needsCity ? `
      <div style="background:#fbf5e8; border:1px solid #e6d3a3; border-radius:12px; padding:14px 16px; margin:18px 0;">
        <p style="font-size:15px; margin:0 0 8px;"><strong>שימו לב!</strong> הרישום לגנים וכיתה א' אינו תקף ללא הרישום באתר העירייה.</p>
        <p style="font-size:15px; margin:0;"><a href="${CITY_REGISTRATION_URL}" style="color:#1b6273; font-weight:bold;">לחצו כאן להמשך רישום באתר העירייה</a></p>
      </div>` : ''}
  `);
  const text = `שלום וברכה,\n\nטופס ההרשמה${childName ? ` עבור ${childName}` : ''}${grade ? ` (${grade})` : ''} התקבל בהצלחה בתלמוד תורה בעל שם טוב.\nניצור עמכם קשר בימים הקרובים.\n` +
    (needsCity ? `\nשימו לב! הרישום לגנים וכיתה א' אינו תקף ללא הרישום באתר העירייה:\n${CITY_REGISTRATION_URL}\n` : '') +
    `\nבברכה,\nהנהלת תלמוד תורה בעל שם טוב\n073-3458288`;
  return { from: `"${FROM_NAME}" <${FROM_ADDRESS}>`, to, subject, html, text };
}

// Sent to whoever used the contact form, when they left an email.
// Deliberately does NOT quote the visitor's message (or a long name): the
// form is public and the address is whatever they typed, so echoing their
// text would let anyone send arbitrary content from the school's mailbox.
function buildContactConfirmationMail({ to, name }) {
  const subject = 'קיבלנו את פנייתכם — תלמוד תורה בעל שם טוב';
  const shortName = String(name || '').trim().slice(0, 40);
  const html = wrapHtml(`
      <p style="font-size:16px;">שלום${shortName ? ` ${escHtml(shortName)}` : ''},</p>
      <p style="font-size:15px;">פנייתכם התקבלה, ונחזור אליכם בהקדם האפשרי.</p>
  `);
  const text = `שלום${shortName ? ` ${shortName}` : ''},\n\nפנייתכם התקבלה, ונחזור אליכם בהקדם האפשרי.\n` +
    `\nבברכה,\nהנהלת תלמוד תורה בעל שם טוב\n073-3458288`;
  return { from: `"${FROM_NAME}" <${FROM_ADDRESS}>`, to, subject, html, text };
}

// "Forgot password" link for an admin. The link is the only secret in it.
function buildPasswordResetMail({ to, username, resetUrl }) {
  const subject = 'איפוס סיסמה לפאנל הניהול — תלמוד תורה בעל שם טוב';
  const html = wrapHtml(`
      <p style="font-size:16px;">שלום,</p>
      <p style="font-size:15px;">התקבלה בקשה לאיפוס הסיסמה של חשבון הניהול <strong>${escHtml(username)}</strong> באתר.</p>
      <p style="text-align:center; margin:24px 0;">
        <a href="${escHtml(resetUrl)}" style="display:inline-block; background:#1b6273; color:#fff; text-decoration:none; font-weight:bold; padding:12px 28px; border-radius:999px;">לבחירת סיסמה חדשה</a>
      </p>
      <p style="font-size:14px; color:#5b6b70;">הקישור תקף ל-30 דקות ולשימוש אחד בלבד.<br />
      אם לא ביקשתם לאפס את הסיסמה, אפשר להתעלם מהודעה זו — הסיסמה הנוכחית נשארת בתוקף.</p>
  `);
  const text = `שלום,\n\nהתקבלה בקשה לאיפוס הסיסמה של חשבון הניהול "${username}" באתר.\n` +
    `לבחירת סיסמה חדשה:\n${resetUrl}\n\nהקישור תקף ל-30 דקות ולשימוש אחד בלבד.\n` +
    `אם לא ביקשתם לאפס את הסיסמה, אפשר להתעלם מהודעה זו.\n\nבברכה,\nהנהלת תלמוד תורה בעל שם טוב`;
  return { from: `"${FROM_NAME}" <${FROM_ADDRESS}>`, to, subject, html, text };
}

async function sendPasswordResetEmail(params) {
  await sendWithRetry(buildPasswordResetMail(params));
}

async function sendRegistrationConfirmationEmail(params) {
  await sendWithRetry(buildRegistrationConfirmationMail(params));
}

async function sendContactConfirmationEmail(params) {
  await sendWithRetry(buildContactConfirmationMail(params));
}

module.exports = {
  buildSignedDocumentMail, sendSignedDocumentEmail,
  buildRegistrationConfirmationMail, sendRegistrationConfirmationEmail,
  buildContactConfirmationMail, sendContactConfirmationEmail,
  buildPasswordResetMail, sendPasswordResetEmail,
  FROM_ADDRESS, APP_URL,
};
