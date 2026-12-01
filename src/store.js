const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { generatePassphrase } = require('./passphrase');

const DATA_DIR = path.join(__dirname, '..', 'data');
const STORE_PATH = path.join(DATA_DIR, 'sessions.json');

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const seeded = {
      sessions: [createSeedSession()],
      events: []
    };
    fs.writeFileSync(STORE_PATH, JSON.stringify(seeded, null, 2), 'utf8');
  }
}

function createSeedSession() {
  const passphrase = {
    code: 'Neela Hathi 42',
    hi: 'नीला हाथी 42',
    mr: 'निळा हत्ती ४२',
    ttsHi: 'नीला हाथी 42',
    ttsMr: 'निळा हत्ती 42',
    number: '42',
    tokens: ['neela', 'नीला', 'निळा', 'hathi', 'हाथी', 'हत्ती', '42', '४२']
  };

  return {
    id: 'ses_ramesh_demo',
    operatorName: 'Sunita',
    operatorRole: 'Village CSC Operator',
    centerName: 'Gramin CSC Kendra, Satara',
    citizenName: 'Ramesh Patil',
    citizenPhone: '+91 98234 54321',
    task: 'PM-Kisan eKYC',
    language: 'mr',
    passphrase,
    handshake: buildHandshakeScripts({
      operatorName: 'Sunita',
      operatorRole: 'Village CSC Operator',
      citizenName: 'Ramesh Patil',
      task: 'PM-Kisan eKYC',
      passphrase
    }),
    status: 'active',
    handshakeVerified: null,
    callState: 'idle',
    smsChecks: [],
    createdAt: new Date().toISOString()
  };
}

function buildHandshakeScripts({ operatorName, operatorRole, citizenName, task, passphrase }) {
  return {
    mr: `नमस्कार ${citizenName}, मी ${operatorRole} ${operatorName} बोलत आहे, ${task} कामासाठी. आजचा गुप्त शब्द आहे: ${passphrase.ttsMr}. जर समोरची व्यक्ती हे शब्द सांगू शकली नाही, तर कृपया फोन ठेवा.`,
    hi: `नमस्ते ${citizenName}, मैं ${operatorRole} ${operatorName} बोल रही हूँ, ${task} के लिए। आज का गुप्त शब्द है: ${passphrase.ttsHi}। अगर सामने वाला यह शब्द न बता पाए, तो कृपया फोन काट दें।`,
    en: `Hello ${citizenName}, this is ${operatorName} (${operatorRole}) calling for ${task}. Today's secret words are: ${passphrase.code}. If the caller cannot say these words, please hang up.`
  };
}

function readStore() {
  ensureDataFile();
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      events: Array.isArray(parsed.events) ? parsed.events : []
    };
  } catch {
    return { sessions: [createSeedSession()], events: [] };
  }
}

function writeStore(data) {
  ensureDataFile();
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), 'utf8');
}

function listSessions() {
  const store = readStore();
  return store.sessions;
}

function getSession(id) {
  const store = readStore();
  return store.sessions.find((s) => s.id === id) || null;
}

function createSession(payload) {
  const store = readStore();
  const passphrase = generatePassphrase();
  const operatorName = String(payload.operatorName || 'Sunita').trim();
  const operatorRole = String(payload.operatorRole || 'Village CSC Operator').trim();
  const centerName = String(payload.centerName || 'Gramin CSC Kendra').trim();
  const citizenName = String(payload.citizenName || 'Ramesh Patil').trim();
  const citizenPhone = String(payload.citizenPhone || '+91 98XXX X4321').trim();
  const task = String(payload.task || 'PM-Kisan eKYC').trim();
  const language = payload.language === 'hi' ? 'hi' : 'mr';

  const session = {
    id: `ses_${crypto.randomBytes(4).toString('hex')}`,
    operatorName,
    operatorRole,
    centerName,
    citizenName,
    citizenPhone,
    task,
    language,
    passphrase,
    handshake: buildHandshakeScripts({
      operatorName,
      operatorRole,
      citizenName,
      task,
      passphrase
    }),
    status: 'active',
    handshakeVerified: null,
    callState: 'idle',
    smsChecks: [],
    createdAt: new Date().toISOString()
  };

  store.sessions.unshift(session);
  store.sessions = store.sessions.slice(0, 30);
  writeStore(store);
  return session;
}

function updateSession(id, updater) {
  const store = readStore();
  const idx = store.sessions.findIndex((s) => s.id === id);
  if (idx === -1) return null;
  const updated = updater({ ...store.sessions[idx] });
  store.sessions[idx] = updated;
  writeStore(store);
  return updated;
}

module.exports = {
  listSessions,
  getSession,
  createSession,
  updateSession,
  buildHandshakeScripts
};
