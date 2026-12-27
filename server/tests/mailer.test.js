import { describe, it, expect } from 'vitest';
// The school mailbox comes from server/.env; set it before loading the mailer
process.env.SMTP_FROM = 'chaiderbs@netzach.org.il';
const { buildSignedDocumentMail } = require('../lib/mailer');

const TINY_PDF = Buffer.from('%PDF-1.4 fake');

describe('buildSignedDocumentMail', () => {
  it('addresses the mail to the signer and includes the document title in the subject', () => {
    const mail = buildSignedDocumentMail({
      to: 'parent@example.com', studentName: 'ישראל ישראלי',
      documentTitle: 'תקנון חיידר', pdfBytes: TINY_PDF, pdfFilename: 'תקנון.pdf'
    });
    expect(mail.to).toBe('parent@example.com');
    expect(mail.subject).toContain('תקנון חיידר');
  });

  it('sends from the institution mailbox with a friendly display name', () => {
    const mail = buildSignedDocumentMail({
      to: 'a@b.com', studentName: 'x', documentTitle: 'y', pdfBytes: TINY_PDF, pdfFilename: 'y.pdf'
    });
    expect(mail.from).toContain('חיידר בעל שם טוב');
    expect(mail.from.toLowerCase()).toContain('chaiderbs@netzach.org.il');
  });

  it('attaches the signed PDF bytes under the given filename', () => {
    const mail = buildSignedDocumentMail({
      to: 'a@b.com', studentName: 'x', documentTitle: 'y', pdfBytes: TINY_PDF, pdfFilename: 'signed-copy.pdf'
    });
    expect(mail.attachments).toHaveLength(1);
    expect(mail.attachments[0].filename).toBe('signed-copy.pdf');
    expect(mail.attachments[0].content).toBe(TINY_PDF);
    expect(mail.attachments[0].contentType).toBe('application/pdf');
  });

  it('mentions the student name in the Hebrew body when one is given', () => {
    const mail = buildSignedDocumentMail({
      to: 'a@b.com', studentName: 'שרה כהן', documentTitle: 'מסמך',
      pdfBytes: TINY_PDF, pdfFilename: 'מסמך.pdf'
    });
    expect(mail.html).toContain('שרה כהן');
    expect(mail.text).toContain('שרה כהן');
  });

  it('still produces a valid mail when no student name is given', () => {
    const mail = buildSignedDocumentMail({
      to: 'a@b.com', studentName: '', documentTitle: 'מסמך', pdfBytes: TINY_PDF, pdfFilename: 'מסמך.pdf'
    });
    expect(mail.html).toContain('מסמך');
    expect(mail.to).toBe('a@b.com');
  });
});

const { buildRegistrationConfirmationMail, buildContactConfirmationMail } = require('../lib/mailer');

describe('buildRegistrationConfirmationMail', () => {
  it('confirms receipt to the parents and names the child', () => {
    const mail = buildRegistrationConfirmationMail({ to: 'a@b.com, c@d.com', childName: 'משה כהן', grade: "כיתה ג'" });
    expect(mail.to).toBe('a@b.com, c@d.com');
    expect(mail.subject).toContain('משה כהן');
    expect(mail.html).toContain('התקבל בהצלחה');
    expect(mail.from.toLowerCase()).toContain('chaiderbs@netzach.org.il');
  });

  it('adds the municipality registration link for gan and first grade only', () => {
    const first = buildRegistrationConfirmationMail({ to: 'a@b.com', childName: 'x', grade: "כיתה א'" });
    const gan = buildRegistrationConfirmationMail({ to: 'a@b.com', childName: 'x', grade: 'גן חובה' });
    const third = buildRegistrationConfirmationMail({ to: 'a@b.com', childName: 'x', grade: "כיתה ג'" });
    expect(first.html).toContain('edu.onecity.co.il');
    expect(gan.text).toContain('edu.onecity.co.il');
    expect(third.html).not.toContain('edu.onecity.co.il');
  });

  it('escapes HTML typed into the form', () => {
    const mail = buildRegistrationConfirmationMail({ to: 'a@b.com', childName: '<script>x</script>', grade: '' });
    expect(mail.html).not.toContain('<script>');
  });
});

describe('buildContactConfirmationMail', () => {
  it('greets by name (escaped) but never echoes the visitor\'s message', () => {
    const mail = buildContactConfirmationMail({ to: 'a@b.com', name: 'יוסי <b>', message: 'click http://evil.example' });
    expect(mail.to).toBe('a@b.com');
    expect(mail.html).toContain('יוסי &lt;b&gt;');
    expect(mail.html).not.toContain('evil.example');
    expect(mail.text).not.toContain('evil.example');
  });

  it('cuts a very long name so it cannot carry a message', () => {
    const mail = buildContactConfirmationMail({ to: 'a@b.com', name: 'x'.repeat(500) });
    expect(mail.text).not.toContain('x'.repeat(41));
  });
});
