'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const nodemailer = require('nodemailer');
const XlsxLite = require('./public/xlsx-lite.js');

// --- Minimal .env loader (no dotenv dependency required) ---
function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile(path.join(__dirname, '.env'));

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY_BYTES = 256 * 1024; // 256 KB

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
};

// --- Lightweight sliding-window rate limiter ---
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 60;
const rateStore = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  const record = rateStore.get(ip);
  if (!record || now > record.resetAt) {
    rateStore.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  record.count += 1;
  return record.count > RATE_MAX_REQUESTS;
}

setInterval(() => {
  const now = Date.now();
  for (const [ip, record] of rateStore.entries()) {
    if (now > record.resetAt) rateStore.delete(ip);
  }
}, RATE_WINDOW_MS).unref();

// --- SMTP transporter setup ---
const emailConfigured = Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASS);
let smtpVerified = false;
let transporter = null;

if (emailConfigured) {
  const transportConfig = process.env.SMTP_HOST
    ? {
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT) || 587,
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS
        }
      }
    : {
        service: 'gmail',
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS
        }
      };

  transporter = nodemailer.createTransport(transportConfig);
  transporter.verify((err) => {
    if (err) {
      smtpVerified = false;
      console.warn('SMTP verification failed:', err.message);
      console.warn('App will remain available in Local Mode until SMTP credentials are updated.');
    } else {
      smtpVerified = true;
      console.log('SMTP verified and ready to send emails.');
    }
  });
} else {
  console.log('No EMAIL_USER/EMAIL_PASS configured — running in Local Mode (exports & local ledger active).');
}

// --- Helpers ---
function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let totalBytes = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        req.destroy();
        reject(Object.assign(new Error('Request payload too large'), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function cleanText(val, maxLen = 500) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function validateAndNormalize(raw) {
  const errors = [];
  const data = {
    firstName: cleanText(raw?.firstName, 100),
    lastName: cleanText(raw?.lastName, 100),
    email: cleanText(raw?.email, 200),
    phone: cleanText(raw?.phone, 50),
    company: cleanText(raw?.company, 150),
    position: cleanText(raw?.position, 150),
    category: cleanText(raw?.category, 60) || 'General',
    address: cleanText(raw?.address, 400),
    yourEmail: cleanText(raw?.yourEmail, 200),
    clientEmail: cleanText(raw?.clientEmail, 200),
    notes: cleanText(raw?.notes, 2000)
  };

  if (!data.firstName) errors.push({ field: 'firstName', msg: 'First name is required' });
  if (!data.lastName) errors.push({ field: 'lastName', msg: 'Last name is required' });
  if (!EMAIL_RE.test(data.email)) errors.push({ field: 'email', msg: 'Valid contact email is required' });
  if (!EMAIL_RE.test(data.yourEmail)) errors.push({ field: 'yourEmail', msg: 'Valid notification email is required' });
  if (data.clientEmail && !EMAIL_RE.test(data.clientEmail)) {
    errors.push({ field: 'clientEmail', msg: 'Client email must be valid if provided' });
  }

  return { data, errors };
}

function buildEntryWorkbookBuffer(data, timestamp) {
  const rows = [
    ['Field', 'Value'],
    ['First Name', data.firstName],
    ['Last Name', data.lastName],
    ['Email', data.email],
    ['Phone', data.phone || '—'],
    ['Company', data.company || '—'],
    ['Position / Title', data.position || '—'],
    ['Category', data.category],
    ['Address', data.address || '—'],
    ['Notes', data.notes || '—'],
    ['Notification Email', data.yourEmail],
    ['Client Email', data.clientEmail || '—'],
    ['Submitted At', timestamp]
  ];
  const bytes = XlsxLite.createWorkbook(rows, {
    sheetName: 'Data Entry',
    colWidths: [22, 44]
  });
  return Buffer.from(bytes);
}

function buildEmailTemplates(data, timestamp, hasAttachment) {
  const fullName = `${data.firstName} ${data.lastName}`;
  const text = [
    `New Data Entry — ${fullName}`,
    `Submitted: ${timestamp}`,
    '',
    'Personal Information:',
    `  Name: ${fullName}`,
    `  Email: ${data.email}`,
    `  Phone: ${data.phone || 'Not provided'}`,
    '',
    'Business Information:',
    `  Company: ${data.company || 'Not provided'}`,
    `  Position: ${data.position || 'Not provided'}`,
    `  Category: ${data.category}`,
    `  Address: ${data.address || 'Not provided'}`,
    '',
    'Notes:',
    `  ${data.notes || 'No additional notes'}`,
    hasAttachment ? '\nAn Excel (.xlsx) copy of this record is attached.' : ''
  ]
    .filter(Boolean)
    .join('\n');

  const row = (label, value) =>
    `<tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#4b5563;font-weight:600;width:36%;">${escapeHtml(label)}</td>` +
    `<td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#111827;">${escapeHtml(value || 'Not provided')}</td></tr>`;

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;">
      <div style="background:#1f6f43;color:#ffffff;padding:20px 24px;">
        <h2 style="margin:0;font-size:18px;">New Data Entry Submission</h2>
        <p style="margin:4px 0 0;font-size:13px;opacity:0.9;">${escapeHtml(timestamp)}</p>
      </div>
      <div style="padding:20px 24px;background:#ffffff;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          ${row('Name', fullName)}
          ${row('Email', data.email)}
          ${row('Phone', data.phone)}
          ${row('Company', data.company)}
          ${row('Position', data.position)}
          ${row('Category', data.category)}
          ${row('Address', data.address)}
          ${row('Notes', data.notes)}
        </table>
        ${
          hasAttachment
            ? '<p style="margin:16px 0 0;font-size:13px;color:#1f6f43;">An Excel (.xlsx) copy of this record is attached.</p>'
            : ''
        }
      </div>
    </div>
  `.trim();

  return { text, html };
}

async function handleEmailDispatch(req, res, forceAttachExcel) {
  if (!transporter) {
    return sendJson(res, 503, {
      error: 'Email service is not configured. Add EMAIL_USER and EMAIL_PASS in .env to enable SMTP delivery.'
    });
  }

  const body = await readJsonBody(req);
  const rawForm = body.formData || body;
  const attachExcel = forceAttachExcel ?? body.attachExcel !== false;
  const { data, errors } = validateAndNormalize(rawForm);

  if (errors.length) {
    return sendJson(res, 400, { error: 'Validation failed', details: errors });
  }

  const timestamp = new Date().toLocaleString();
  const { text, html } = buildEmailTemplates(data, timestamp, attachExcel);
  const attachments = [];

  if (attachExcel) {
    const fileStamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    attachments.push({
      filename: `data-entry-${fileStamp}.xlsx`,
      content: buildEntryWorkbookBuffer(data, timestamp),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  const recipients = [data.yourEmail];
  if (data.clientEmail && data.clientEmail.toLowerCase() !== data.yourEmail.toLowerCase()) {
    recipients.push(data.clientEmail);
  }

  const subject = `Data Entry: ${data.firstName} ${data.lastName}${data.company ? ` (${data.company})` : ''}`;

  await Promise.all(
    recipients.map((to) =>
      transporter.sendMail({
        from: process.env.EMAIL_USER,
        to,
        replyTo: data.email,
        subject,
        text,
        html,
        attachments
      })
    )
  );

  return sendJson(res, 200, {
    success: true,
    message: `Email${recipients.length > 1 ? 's' : ''} sent to ${recipients.join(', ')}${attachExcel ? ' with Excel attachment' : ''}.`,
    recipients
  });
}

// --- Static file server (strictly sandboxed to public/) ---
function serveStatic(req, res, pathname) {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  let decoded;
  try {
    decoded = decodeURIComponent(safePath);
  } catch {
    res.writeHead(400, SECURITY_HEADERS);
    return res.end('Bad Request');
  }

  const resolved = path.resolve(PUBLIC_DIR, `.${decoded}`);
  if (resolved !== PUBLIC_DIR && !resolved.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403, SECURITY_HEADERS);
    return res.end('Forbidden');
  }

  fs.stat(resolved, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }

    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
    });
    fs.createReadStream(resolved).pipe(res);
  });
}

// --- HTTP Server ---
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const { pathname } = url;

  if (pathname.startsWith('/api/')) {
    const clientIp = req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      return sendJson(res, 429, { error: 'Too many requests. Please wait a few minutes and try again.' });
    }

    try {
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          status: 'ok',
          emailConfigured,
          smtpVerified
        });
      }

      if (req.method === 'POST' && pathname === '/api/submit') {
        return await handleEmailDispatch(req, res, undefined);
      }

      if (req.method === 'POST' && pathname === '/api/send-email') {
        return await handleEmailDispatch(req, res, false);
      }

      if (req.method === 'POST' && pathname === '/api/send-excel') {
        return await handleEmailDispatch(req, res, true);
      }

      if (req.method === 'POST' && pathname === '/api/test-email') {
        if (!transporter) {
          return sendJson(res, 503, { error: 'SMTP is not configured in .env.' });
        }
        await transporter.sendMail({
          from: process.env.EMAIL_USER,
          to: process.env.EMAIL_USER,
          subject: 'Test Email — Data Entry Lite',
          text: 'Your SMTP configuration for Data Entry Lite is working properly.',
          html: '<p>Your SMTP configuration for <strong>Data Entry Lite</strong> is working properly.</p>'
        });
        smtpVerified = true;
        return sendJson(res, 200, { success: true, message: 'Test email sent to your configured mailbox.' });
      }

      return sendJson(res, 404, { error: 'API route not found' });
    } catch (error) {
      const status = error.status || 500;
      console.error(`API error [${req.method} ${pathname}]:`, error.message);
      return sendJson(res, status, {
        error: status >= 500 ? 'Failed to process request' : error.message,
        details: status >= 500 ? error.message : undefined
      });
    }
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    return serveStatic(req, res, pathname);
  }

  res.writeHead(405, SECURITY_HEADERS);
  res.end('Method Not Allowed');
});

server.listen(PORT, HOST, () => {
  console.log(`Data Entry Lite listening on http://${HOST}:${PORT}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
