// Transactional email (password reset links) through Resend's HTTP API.
// No SDK: one fetch. Configured by two Vercel env vars:
//   RESEND_API_KEY  - the API key
//   EMAIL_FROM      - sender, e.g. "Womanie <no-reply@womanie.info>"
//                     (the domain must be verified in Resend)
// Without them, emailConfigured() is false and callers fall back to
// "write to support" instead of pretending an email went out.
import { errSummary } from './log-safe.js';

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

/** Sends one email. True when the provider accepted it. Never throws. */
export async function sendEmail(msg: OutgoingEmail): Promise<boolean> {
  if (!emailConfigured()) return false;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html }),
    });
    if (!r.ok) console.error('sendEmail: provider answered', r.status);
    return r.ok;
  } catch (e) {
    console.error('sendEmail failed:', errSummary(e));
    return false;
  }
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** The reset email: plain words, the link, what to do if it wasn't her. */
export function passwordResetEmail(to: string, link: string): OutgoingEmail {
  const text = [
    'Hello,',
    '',
    'Someone (hopefully you) asked to reset the password of your Womanie account.',
    'Open this link within 1 hour to choose a new password:',
    '',
    link,
    '',
    "If you didn't ask for this, you can ignore this email: your password stays the same.",
    '',
    'Womanie',
  ].join('\n');
  const html = `<p>Hello,</p>
<p>Someone (hopefully you) asked to reset the password of your Womanie account.<br>Open this link within 1 hour to choose a new password:</p>
<p><a href="${escapeHtml(link)}">Choose a new password</a></p>
<p style="color:#666;font-size:13px">Or copy this address into your browser:<br>${escapeHtml(link)}</p>
<p>If you didn't ask for this, you can ignore this email: your password stays the same.</p>
<p>Womanie</p>`;
  return { to, subject: 'Reset your Womanie password', text, html };
}
