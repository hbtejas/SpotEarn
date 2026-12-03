const config = require('../config');
const { log } = require('../logging');

let transporter = null;
let nodemailer = null;

function enabled() {
  return config.email.provider === 'smtp' || config.email.provider === 'capture';
}

function configured() {
  return config.email.provider === 'capture' || Boolean(config.email.smtp.host && config.email.from);
}

function getTransporter() {
  if (config.email.provider !== 'smtp') return null;
  if (!nodemailer) nodemailer = require('nodemailer');
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.email.smtp.host,
      port: config.email.smtp.port,
      secure: config.email.smtp.secure,
      auth: config.email.smtp.user ? { user: config.email.smtp.user, pass: config.email.smtp.pass } : undefined,
    });
  }
  return transporter;
}

async function sendMail({ to, subject, text, html }) {
  if (!configured()) throw Object.assign(new Error('Email transport is not configured'), { status: 503, code: 'EMAIL_UNAVAILABLE' });
  if (config.email.provider === 'capture') {
    log('info', 'email.captured', { to, subject });
    return { captured: true, messageId: `capture-${Date.now()}` };
  }
  const info = await getTransporter().sendMail({ from: config.email.from, to, subject, text, html });
  return { captured: false, messageId: info.messageId };
}

async function sendVerification({ to, name, token }) {
  const url = `${config.clientOrigin}/auth?verify=${encodeURIComponent(token)}`;
  return sendMail({
    to,
    subject: 'Verify your SpotEarn email',
    text: `Hi ${name || 'there'}, verify your email by opening ${url}. This link expires in 24 hours.`,
    html: `<p>Hi ${name || 'there'},</p><p><a href="${url}">Verify your SpotEarn email</a>. This link expires in 24 hours.</p>`,
  });
}

async function sendPasswordReset({ to, name, token }) {
  const url = `${config.clientOrigin}/auth?reset=${encodeURIComponent(token)}`;
  return sendMail({
    to,
    subject: 'Reset your SpotEarn password',
    text: `Hi ${name || 'there'}, reset your password by opening ${url}. This link expires in 30 minutes.`,
    html: `<p>Hi ${name || 'there'},</p><p><a href="${url}">Reset your SpotEarn password</a>. This link expires in 30 minutes.</p>`,
  });
}

module.exports = { enabled, configured, sendMail, sendVerification, sendPasswordReset };
