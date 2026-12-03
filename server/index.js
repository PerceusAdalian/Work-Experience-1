const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { sendToSupport } = require('./support');

const app = express();
const PORT = process.env.PORT || 3000;
const SECRET = process.env.FORM_SECRET || crypto.randomBytes(32).toString('hex');
const MIN_MS = 3000;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const sign = (ts) => crypto.createHmac('sha256', SECRET).update(String(ts)).digest('hex');

function looksLikeBot({ website, form_ts, form_sig } = {}) {
  if (typeof website === 'string' && website.trim() !== '') return 'honeypot';

  const ts = Number(form_ts);
  if (!ts || typeof form_sig !== 'string') return 'missing-token';

  const expected = Buffer.from(sign(ts));
  const given = Buffer.from(form_sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
    return 'bad-signature';
  }

  const elapsed = Date.now() - ts;
  if (elapsed < MIN_MS) return 'too-fast';
  if (elapsed > MAX_AGE_MS) return 'expired';
  return null;
}

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));

app.get('/contact/token', (req, res) => {
  const ts = Date.now();
  res.set('Cache-Control', 'no-store');
  res.json({ ts, sig: sign(ts) });
});

app.post('/contact', (req, res) => {
  const reason = looksLikeBot(req.body);
  if (reason) {
    console.warn(`[spam] Dropped contact submission: ${reason}`);
    return res.json({ ok: true });
  }

  const name = (req.body.name || '').trim();
  const email = (req.body.email || '').trim();
  const message = (req.body.message || '').trim();

  if (!name || !email || !message) {
    return res.status(400).json({ ok: false, error: 'Please fill in your name, email and message.' });
  }

  sendToSupport({ name, email, message });
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Calico Media site running at http://localhost:${PORT}`);
});