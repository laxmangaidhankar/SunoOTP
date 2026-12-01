const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const { listSessions, getSession, createSession, updateSession } = require('./src/store');
const { verifyPassphrase } = require('./src/passphrase');
const { analyzeSms } = require('./src/smsAnalyzer');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const SMS_PRESETS = [
  {
    id: 'pmkisan-safe',
    label: 'PM-Kisan eKYC OTP (Safe)',
    category: 'safe',
    sender: 'VM-PMKISN',
    text: 'Dear Farmer, 482910 is your OTP for PM-Kisan eKYC Aadhaar verification on pmkisan.gov.in. Valid for 10 mins. Do not share for bank transactions.'
  },
  {
    id: 'scholarship-safe',
    label: 'MahaDBT Scholarship OTP (Safe)',
    category: 'safe',
    sender: 'JD-MAHADBT',
    text: 'Your OTP for MahaDBT Scholarship portal login & form submission is 739204. Valid for 15 minutes. - NIC'
  },
  {
    id: 'ration-safe',
    label: 'Ration Card NFSA eKYC (Safe)',
    category: 'safe',
    sender: 'AX-EPDSIN',
    text: 'OTP 615839 for Ration Card NFSA eKYC authentication at CSC Digital Seva portal. Valid for 10 mins.'
  },
  {
    id: 'sbi-debit-danger',
    label: 'SBI Bank Debit ₹15,000 (Danger)',
    category: 'danger',
    sender: 'AD-SBIINB',
    text: 'ALERT: OTP 904512 for Rs. 15,000.00 debit from A/c XX4821 via IMPS transfer to Ramesh Kumar. Never share this OTP with anyone.'
  },
  {
    id: 'upi-mandate-danger',
    label: 'UPI AutoPay Mandate ₹4,999 (Danger)',
    category: 'danger',
    sender: 'JM-UPIPAY',
    text: 'Your UPI AutoPay mandate OTP is 331892 to authorize recurring debit of INR 4,999.00 from your bank account. Do not share.'
  },
  {
    id: 'phishing-caution',
    label: 'Fake KYC Block Link (Caution)',
    category: 'caution',
    sender: '+91-9811022334',
    text: 'URGENT: Your bank KYC has expired and account will be blocked today! Verify immediately at http://bit.ly/kyc-update-99 with OTP 551029.'
  }
];

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 256) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const fullPath = path.normalize(path.join(PUBLIC_DIR, safePath));

  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    const ext = path.extname(fullPath);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream'
    });
    res.end(content);
  });
}

async function handleApi(req, res, pathname) {
  if (req.method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, service: 'SunoOTP', time: new Date().toISOString() });
  }

  if (req.method === 'GET' && pathname === '/api/sms-presets') {
    return sendJson(res, 200, { presets: SMS_PRESETS });
  }

  if (req.method === 'GET' && pathname === '/api/sessions') {
    return sendJson(res, 200, { sessions: listSessions() });
  }

  if (req.method === 'POST' && pathname === '/api/sessions') {
    try {
      const body = await readJsonBody(req);
      const session = createSession(body);
      return sendJson(res, 201, { session });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  const sessionMatch = pathname.match(/^\/api\/sessions\/([^/]+)$/);
  if (req.method === 'GET' && sessionMatch) {
    const session = getSession(sessionMatch[1]);
    if (!session) return sendJson(res, 404, { error: 'Session not found' });
    return sendJson(res, 200, { session });
  }

  const verifyMatch = pathname.match(/^\/api\/sessions\/([^/]+)\/verify-handshake$/);
  if (req.method === 'POST' && verifyMatch) {
    try {
      const body = await readJsonBody(req);
      const session = getSession(verifyMatch[1]);
      if (!session) return sendJson(res, 404, { error: 'Session not found' });

      const result = verifyPassphrase(session.passphrase, body.spokenPhrase);
      const updated = updateSession(session.id, (s) => ({
        ...s,
        handshakeVerified: {
          matched: result.matched,
          spokenPhrase: body.spokenPhrase || '',
          reason: result.reason,
          checkedAt: new Date().toISOString()
        },
        callState: result.matched ? 'verified' : 'scam_alert'
      }));

      return sendJson(res, 200, {
        verification: result,
        session: updated
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  const callMatch = pathname.match(/^\/api\/sessions\/([^/]+)\/simulate-call$/);
  if (req.method === 'POST' && callMatch) {
    try {
      const body = await readJsonBody(req);
      const updated = updateSession(callMatch[1], (s) => ({
        ...s,
        callState: body.callState || 'connected',
        language: body.language || s.language
      }));
      if (!updated) return sendJson(res, 404, { error: 'Session not found' });
      return sendJson(res, 200, { session: updated });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === 'POST' && pathname === '/api/analyze-sms') {
    try {
      const body = await readJsonBody(req);
      const session = body.sessionId ? getSession(body.sessionId) : null;
      const effectiveSession = session
        ? { ...session, language: body.language || session.language }
        : { language: body.language || 'mr' };

      const analysis = analyzeSms(body.smsText, effectiveSession);

      let updatedSession = session;
      if (session) {
        updatedSession = updateSession(session.id, (s) => ({
          ...s,
          smsChecks: [
            {
              id: `chk_${Date.now()}`,
              smsText: body.smsText,
              source: body.source || 'manual',
              verdict: analysis.verdict,
              riskLevel: analysis.riskLevel,
              otp: analysis.otp,
              amount: analysis.amount,
              reasons: analysis.reasons,
              checkedAt: new Date().toISOString()
            },
            ...(s.smsChecks || [])
          ].slice(0, 15)
        }));
      }

      return sendJson(res, 200, {
        analysis,
        session: updatedSession
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  return sendJson(res, 404, { error: 'API route not found' });
}

const server = http.createServer((req, res) => {
  const parsed = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (parsed.pathname.startsWith('/api/')) {
    return handleApi(req, res, parsed.pathname);
  }
  return serveStatic(req, res, parsed.pathname);
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`SunoOTP server running at http://localhost:${PORT}`);
  });
}

module.exports = { server };
