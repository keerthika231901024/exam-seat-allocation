import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { HttpError } from './errors.js';

let transport = null;
/** Messages captured when SMTP is not configured (development / tests only). */
export const outbox = [];

function getTransport() {
  if (transport) return transport;
  if (config.mail.enabled) {
    transport = nodemailer.createTransport({
      host: config.mail.host,
      port: config.mail.port,
      secure: config.mail.secure,
      auth: config.mail.user ? { user: config.mail.user, pass: config.mail.pass } : undefined,
    });
  }
  return transport;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function layout(title, intro, buttonText, url, outro) {
  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Segoe UI,Arial,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" style="max-width:520px;background:#fff;border-radius:12px;border:1px solid #e2e8f0">
<tr><td style="background:#0b2a6b;color:#fff;padding:18px 24px;border-radius:12px 12px 0 0;font-weight:600">Examination Seat Allocation System</td></tr>
<tr><td style="padding:24px">
<h2 style="margin:0 0 12px;font-size:20px">${esc(title)}</h2>
<p style="margin:0 0 20px;line-height:1.55;color:#334155">${esc(intro)}</p>
<p style="margin:0 0 20px"><a href="${esc(url)}" style="background:#1d4ed8;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;display:inline-block">${esc(buttonText)}</a></p>
<p style="margin:0 0 8px;font-size:13px;color:#64748b">If the button does not work, copy this link into your browser:</p>
<p style="margin:0 0 20px;font-size:12px;word-break:break-all;color:#1d4ed8">${esc(url)}</p>
<p style="margin:0;font-size:13px;color:#64748b">${esc(outro)}</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = `${title}\n\n${intro}\n\n${buttonText}: ${url}\n\n${outro}\n`;
  return { html, text };
}

export async function sendMail({ to, subject, html, text, meta }) {
  const t = getTransport();
  if (!t) {
    // No SMTP configured (never allowed in production – see assertProductionConfig).
    outbox.push({ to, subject, text, meta, at: new Date().toISOString() });
    if (outbox.length > 50) outbox.shift();
    if (!config.isTest) {
      console.log(`\n[mail] SMTP is not configured – email NOT sent. Development copy:\n  To: ${to}\n  Subject: ${subject}\n${text.replace(/^/gm, '  ')}`);
    }
    return;
  }
  try {
    await t.sendMail({ from: config.mail.from, to, subject, html, text });
  } catch (err) {
    console.error(`[mail] sending to ${to} failed: ${err.message}`);
    throw new HttpError(502, 'The email could not be sent right now. Please try again later or contact the administrator.');
  }
}

export function sendPasswordResetEmail(user, token) {
  const url = `${config.appUrl}/#/reset-password?token=${encodeURIComponent(token)}`;
  const body = layout(
    'Reset your password',
    `Hello ${user.name}, we received a request to reset the password for ${user.email}.`,
    'Reset Password',
    url,
    `This link expires in ${config.auth.resetTokenMinutes} minutes and can be used once. If you did not request a reset, ignore this email – your password stays the same.`,
  );
  return sendMail({ to: user.email, subject: 'Password reset – Examination Seat Allocation', ...body, meta: { type: 'reset', token } });
}

export async function verifyMailTransport() {
  const t = getTransport();
  if (!t) return false;
  await t.verify();
  return true;
}
