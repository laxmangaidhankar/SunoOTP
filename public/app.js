const state = {
  language: 'mr',
  view: 'split',
  sessions: [],
  activeSession: null,
  presets: [],
  lastVerdict: null,
  audioCtx: null
};

// --- WEB AUDIO SYNTHESIZER (DTMF, Chime, Urgent Alarm, Ringtone) ---
function getAudioCtx() {
  if (!state.audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) state.audioCtx = new Ctx();
  }
  if (state.audioCtx && state.audioCtx.state === 'suspended') {
    state.audioCtx.resume();
  }
  return state.audioCtx;
}

const DTMF_FREQS = {
  '1': [697, 1209], '2': [697, 1336], '3': [697, 1477],
  '4': [770, 1209], '5': [770, 1336], '6': [770, 1477],
  '7': [852, 1209], '8': [852, 1336], '9': [852, 1477],
  '*': [941, 1209], '0': [941, 1336], '#': [941, 1477]
};

function playDtmf(digit) {
  const ctx = getAudioCtx();
  const freqs = DTMF_FREQS[digit];
  if (!ctx || !freqs) return;
  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
  gain.connect(ctx.destination);

  freqs.forEach((f) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.14);
  });
}

function playToneSequence(notes, type = 'sine') {
  const ctx = getAudioCtx();
  if (!ctx) return;
  let offset = ctx.currentTime;
  notes.forEach(({ freq, dur, vol = 0.1 }) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, offset);
    gain.gain.setValueAtTime(vol, offset);
    gain.gain.exponentialRampToValueAtTime(0.001, offset + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(offset);
    osc.stop(offset + dur);
    offset += dur + 0.04;
  });
}

function playSoundForVerdict(riskLevel) {
  if (riskLevel === 'safe') {
    playToneSequence([
      { freq: 523.25, dur: 0.14, vol: 0.09 },
      { freq: 659.25, dur: 0.18, vol: 0.1 }
    ], 'sine');
  } else if (riskLevel === 'danger') {
    playToneSequence([
      { freq: 880, dur: 0.15, vol: 0.14 },
      { freq: 660, dur: 0.15, vol: 0.14 },
      { freq: 880, dur: 0.18, vol: 0.14 }
    ], 'sawtooth');
  } else {
    playToneSequence([
      { freq: 587.33, dur: 0.14, vol: 0.1 },
      { freq: 587.33, dur: 0.14, vol: 0.1 }
    ], 'triangle');
  }
}

// --- WEB SPEECH API (TTS & STT) ---
function speak(text, lang = state.language) {
  const indicator = document.getElementById('voiceIndicator');
  const statusText = document.getElementById('voiceStatusText');
  if (!('speechSynthesis' in window)) {
    statusText.textContent = 'TTS Unavailable (Text Shown)';
    return;
  }

  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  const targetLocale = lang === 'hi' ? 'hi-IN' : 'mr-IN';
  utter.lang = targetLocale;
  utter.rate = 0.94;

  const voices = window.speechSynthesis.getVoices();
  const matched =
    voices.find((v) => v.lang.toLowerCase() === targetLocale.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ||
    voices.find((v) => v.lang.toLowerCase().includes('in'));
  if (matched) utter.voice = matched;

  utter.onstart = () => {
    indicator.classList.add('speaking');
    statusText.textContent = lang === 'hi' ? 'बोल रहा है (Hindi)...' : 'बोलत आहे (Marathi)...';
  };
  utter.onend = () => {
    indicator.classList.remove('speaking');
    statusText.textContent = 'Voice Ready';
  };
  utter.onerror = () => {
    indicator.classList.remove('speaking');
    statusText.textContent = 'Voice Ready';
  };

  window.speechSynthesis.speak(utter);
}

// --- API HELPERS ---
async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

// --- RENDERING ---
function renderLanguageUi() {
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.lang === state.language);
  });

  const isMr = state.language === 'mr';
  document.getElementById('hsTitle').textContent = isMr
    ? 'Spoken Handshake · कॉलची खात्री'
    : 'Spoken Handshake · कॉल की पुष्टि';
  document.getElementById('smsTitle').textContent = isMr
    ? 'SMS Arrives · मेसेज तपासा'
    : 'SMS Arrives · संदेश जांचें';

  if (state.activeSession) {
    document.getElementById('citizenHeading').textContent = isMr
      ? `${state.activeSession.citizenName} यांचा फोन · Citizen Shield`
      : `${state.activeSession.citizenName} का फोन · Citizen Shield`;
    renderActiveSession();
  }
}

function renderActiveSession() {
  const s = state.activeSession;
  if (!s) return;

  document.getElementById('sessTitle').textContent = `${s.task} · ${s.citizenName}`;
  document.getElementById('sessMeta').textContent = `Operator: ${s.operatorName} (${s.operatorRole}) · ${s.citizenPhone}`;

  const localPhrase = state.language === 'hi' ? s.passphrase.hi : s.passphrase.mr;
  document.getElementById('passphraseLocal').textContent = localPhrase;
  document.getElementById('passphraseRoman').textContent = s.passphrase.code;

  const badge = document.getElementById('sessStatusBadge');
  badge.className = 'badge';
  if (s.callState === 'verified') {
    badge.classList.add('badge-verified');
    badge.textContent = 'VERIFIED CALL';
  } else if (s.callState === 'scam_alert') {
    badge.classList.add('badge-alert');
    badge.textContent = 'SCAM BLOCKED';
  } else {
    badge.classList.add('badge-active');
    badge.textContent = s.callState === 'ringing' ? 'RINGING' : 'ACTIVE';
  }

  const script = s.handshake[state.language] || s.handshake.mr;
  document.getElementById('handshakeScript').textContent = `"${script}"`;

  renderAuditLog(s);
}

function renderAuditLog(s) {
  const list = document.getElementById('auditLog');
  const items = [];

  if (s.handshakeVerified) {
    items.push({
      cls: s.handshakeVerified.matched ? 'audit-safe' : 'audit-danger',
      text: s.handshakeVerified.matched
        ? `✅ Handshake verified: Caller spoke "${s.handshakeVerified.spokenPhrase}"`
        : `🚨 Scam alert: Caller failed passphrase ("${s.handshakeVerified.spokenPhrase}")`
    });
  }

  (s.smsChecks || []).forEach((chk) => {
    const cls = chk.riskLevel === 'safe' ? 'audit-safe' : chk.riskLevel === 'danger' ? 'audit-danger' : 'audit-caution';
    const tag = chk.verdict === 'SAFE_PORTAL_OTP' ? 'SAFE OTP' : chk.verdict === 'DANGER_FINANCIAL' ? 'DANGER ALARM' : 'CAUTION';
    items.push({
      cls,
      text: `${tag}${chk.otp ? ` (${chk.otp})` : ''}${chk.amount ? ` · ${chk.amount}` : ''} — ${chk.reasons[0] || ''}`
    });
  });

  document.getElementById('auditCount').textContent = `${items.length} events`;
  if (items.length === 0) {
    list.innerHTML = '<li class="audit-empty">Waiting for call handshake or SMS check...</li>';
    return;
  }

  list.innerHTML = items
    .map((item) => `<li class="${item.cls}">${escapeHtml(item.text)}</li>`)
    .join('');
}

function renderSessionSwitcher() {
  const sel = document.getElementById('sessionSwitcher');
  sel.innerHTML = state.sessions
    .map((s) => `<option value="${s.id}" ${state.activeSession?.id === s.id ? 'selected' : ''}>${escapeHtml(s.citizenName)} — ${escapeHtml(s.task)} (${escapeHtml(s.passphrase.code)})</option>`)
    .join('');
}

function renderPresets() {
  const container = document.getElementById('presetChips');
  container.innerHTML = state.presets
    .map((p) => `<button type="button" class="preset-chip ${p.category}" data-preset-id="${p.id}">${escapeHtml(p.label)}</button>`)
    .join('');

  container.querySelectorAll('.preset-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = state.presets.find((p) => p.id === btn.dataset.presetId);
      if (!preset) return;
      document.getElementById('smsInput').value = preset.text;
      showSmsOnPhone(preset.sender, preset.text);
      runSmsAnalysis(preset.text, 'keypad-forward');
    });
  });
}

function showSmsOnPhone(sender, text) {
  const box = document.getElementById('screenSmsPreview');
  document.getElementById('screenSmsSender').textContent = sender;
  document.getElementById('screenSmsSnippet').textContent = text;
  box.classList.remove('hidden');
}

function setPhoneScreen(title, subtitle, ringing = false) {
  const screen = document.getElementById('phoneScreen');
  screen.classList.toggle('ringing', ringing);
  document.getElementById('screenTitle').textContent = title;
  document.getElementById('screenSubtitle').textContent = subtitle;
}

function renderVerdict(analysis) {
  state.lastVerdict = analysis;
  const card = document.getElementById('verdictCard');
  const icon = document.getElementById('verdictIcon');
  const tag = document.getElementById('verdictTag');
  const headline = document.getElementById('verdictHeadline');
  const spokenEl = document.getElementById('verdictSpoken');
  const meta = document.getElementById('verdictMeta');
  const reasonsEl = document.getElementById('verdictReasons');
  const replayBtn = document.getElementById('btnReplayVerdict');

  card.className = 'card verdict-card';
  meta.classList.remove('hidden');
  reasonsEl.classList.remove('hidden');
  replayBtn.classList.remove('hidden');

  const spokenText = analysis.spoken[state.language] || analysis.spoken.mr;
  spokenEl.textContent = spokenText;

  if (analysis.verdict === 'SAFE_PORTAL_OTP') {
    card.classList.add('verdict-safe');
    icon.textContent = '✅';
    tag.textContent = state.language === 'mr' ? 'सुरक्षित · SAFE PORTAL OTP' : 'सुरक्षित · SAFE PORTAL OTP';
    headline.textContent = state.language === 'mr'
      ? 'निश्चिंत राहा — हा सरकारी पोर्टल OTP आहे'
      : 'चिंता न करें — यह सरकारी पोर्टल OTP है';
  } else if (analysis.verdict === 'DANGER_FINANCIAL') {
    card.classList.add('verdict-danger');
    icon.textContent = '🚨';
    tag.textContent = state.language === 'mr' ? 'धोका · URGENT FINANCIAL ALARM' : 'खतरा · URGENT FINANCIAL ALARM';
    headline.textContent = state.language === 'mr'
      ? 'सावधान! हा OTP अजिबात सांगू नका!'
      : 'सावधान! यह OTP बिल्कुल न बताएं!';
  } else {
    card.classList.add('verdict-caution');
    icon.textContent = '⚠️';
    tag.textContent = 'CAUTION · VERIFY BEFORE SHARING';
    headline.textContent = state.language === 'mr'
      ? 'थांबा — मेसेज संशयास्पद आहे'
      : 'रुकें — संदेश संदिग्ध है';
  }

  document.getElementById('metaOtp').textContent = `OTP: ${analysis.otp || 'None detected'}`;
  document.getElementById('metaAmount').textContent = `Amount: ${analysis.amount || 'None'}`;
  document.getElementById('metaConfidence').textContent = `Confidence: ${Math.round((analysis.confidence || 0.75) * 100)}%`;

  reasonsEl.innerHTML = (analysis.reasons || [])
    .map((r) => `<li>${escapeHtml(r)}</li>`)
    .join('');

  playSoundForVerdict(analysis.riskLevel);
  speak(spokenText, state.language);
}

// --- ACTIONS ---
async function verifyCallerPhrase(phrase) {
  if (!state.activeSession) return;
  const { verification, session } = await api(`/api/sessions/${state.activeSession.id}/verify-handshake`, {
    method: 'POST',
    body: JSON.stringify({ spokenPhrase: phrase })
  });
  state.activeSession = session;
  renderActiveSession();

  const box = document.getElementById('handshakeResult');
  box.classList.remove('hidden', 'safe', 'danger');

  if (verification.matched) {
    box.classList.add('safe');
    const msg = state.language === 'mr'
      ? `✅ खात्री पटली! हा खरा ${session.operatorRole} (${session.operatorName}) आहे.`
      : `✅ पुष्टि हुई! यह असली ${session.operatorRole} (${session.operatorName}) हैं।`;
    box.textContent = msg;
    setPhoneScreen(`Connected: ${session.operatorName}`, `Verified · ${session.task}`, false);
    playSoundForVerdict('safe');
    speak(msg.replace('✅ ', ''), state.language);
  } else {
    box.classList.add('danger');
    const msg = state.language === 'mr'
      ? '🚨 सावधान! समोरची व्यक्ती गुप्त शब्द सांगू शकली नाही. हा फ्रॉड असू शकतो, लगेच फोन ठेवा!'
      : '🚨 सावधान! सामने वाला गुप्त शब्द नहीं बता पाया। यह धोखाधड़ी हो सकती है, तुरंत फोन काट दें!';
    box.textContent = msg;
    setPhoneScreen('SCAM ALERT!', 'Hang up immediately', false);
    playSoundForVerdict('danger');
    speak(msg.replace('🚨 ', ''), state.language);
  }
}

async function runSmsAnalysis(smsText, source = 'manual') {
  if (!smsText.trim()) return;
  const { analysis, session } = await api('/api/analyze-sms', {
    method: 'POST',
    body: JSON.stringify({
      sessionId: state.activeSession?.id || null,
      language: state.language,
      smsText,
      source
    })
  });
  if (session) {
    state.activeSession = session;
    renderActiveSession();
  }
  renderVerdict(analysis);
}

async function simulateIncomingCall() {
  if (!state.activeSession) return;
  const { session } = await api(`/api/sessions/${state.activeSession.id}/simulate-call`, {
    method: 'POST',
    body: JSON.stringify({ callState: 'ringing', language: state.language })
  });
  state.activeSession = session;
  renderActiveSession();

  setPhoneScreen(`${session.operatorName} (CSC)`, `Incoming: ${session.task}`, true);
  playToneSequence([
    { freq: 659, dur: 0.16, vol: 0.08 },
    { freq: 784, dur: 0.16, vol: 0.08 },
    { freq: 988, dur: 0.22, vol: 0.09 }
  ]);
  const script = session.handshake[state.language] || session.handshake.mr;
  speak(script, state.language);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// --- EVENT WIRING ---
function bindEvents() {
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.language = btn.dataset.lang;
      renderLanguageUi();
    });
  });

  document.querySelectorAll('.view-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.view = btn.dataset.view;
      document.querySelectorAll('.view-btn').forEach((b) => b.classList.toggle('active', b === btn));
      const ws = document.getElementById('workspace');
      ws.className = `workspace view-${state.view}`;
    });
  });

  document.getElementById('btnTestVoice').addEventListener('click', () => {
    const sample = state.language === 'hi'
      ? 'नमस्ते, मैं सुनो ओटीपी हूँ। आपकी आवाज़ सुरक्षा तैयार है।'
      : 'नमस्कार, मी सुनो ओटीपी आहे. तुमची आवाज सुरक्षा तयार आहे.';
    speak(sample, state.language);
  });

  document.getElementById('sessionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      operatorName: document.getElementById('operatorName').value,
      operatorRole: document.getElementById('operatorRole').value,
      citizenName: document.getElementById('citizenName').value,
      citizenPhone: document.getElementById('citizenPhone').value,
      task: document.getElementById('taskSelect').value,
      language: document.getElementById('sessionLang').value
    };
    const { session } = await api('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    state.language = session.language;
    state.sessions.unshift(session);
    state.activeSession = session;
    renderSessionSwitcher();
    renderLanguageUi();
    document.getElementById('handshakeResult').classList.add('hidden');
  });

  document.getElementById('sessionSwitcher').addEventListener('change', (e) => {
    const found = state.sessions.find((s) => s.id === e.target.value);
    if (found) {
      state.activeSession = found;
      state.language = found.language || 'mr';
      renderLanguageUi();
    }
  });

  document.getElementById('btnSimulateCall').addEventListener('click', simulateIncomingCall);

  document.getElementById('btnPlayHandshake').addEventListener('click', () => {
    if (!state.activeSession) return;
    const script = state.activeSession.handshake[state.language] || state.activeSession.handshake.mr;
    speak(script, state.language);
  });

  document.getElementById('btnVerifyReal').addEventListener('click', () => {
    if (!state.activeSession) return;
    verifyCallerPhrase(state.activeSession.passphrase.code);
  });

  document.getElementById('btnVerifyFake').addEventListener('click', () => {
    verifyCallerPhrase('Tell me OTP quickly no time for words');
  });

  document.getElementById('btnCheckPhrase').addEventListener('click', () => {
    const val = document.getElementById('callerPhraseInput').value;
    if (val.trim()) verifyCallerPhrase(val);
  });

  document.getElementById('btnAnalyzeSms').addEventListener('click', () => {
    runSmsAnalysis(document.getElementById('smsInput').value, 'manual');
  });

  document.getElementById('btnReplayVerdict').addEventListener('click', () => {
    if (state.lastVerdict) {
      speak(state.lastVerdict.spoken[state.language] || state.lastVerdict.spoken.mr, state.language);
    }
  });

  document.getElementById('btnMicSms').addEventListener('click', () => {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) {
      alert('Speech recognition is not supported in this browser. Please paste or click a sample SMS.');
      return;
    }
    const rec = new Rec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onresult = (evt) => {
      const transcript = evt.results[0][0].transcript;
      document.getElementById('smsInput').value = transcript;
      runSmsAnalysis(transcript, 'voice-mic');
    };
    rec.start();
  });

  // Keypad Phone buttons
  document.querySelectorAll('.kp-key').forEach((btn) => {
    btn.addEventListener('click', () => {
      const digit = btn.dataset.digit;
      playDtmf(digit);
      if (digit === '1') {
        state.language = 'mr';
        renderLanguageUi();
        speak('मराठी भाषा निवडली आहे.', 'mr');
      } else if (digit === '2') {
        state.language = 'hi';
        renderLanguageUi();
        speak('हिन्दी भाषा चुनी गई है।', 'hi');
      } else if (digit === '0' || digit === '#') {
        const prompt = state.language === 'hi'
          ? 'सुनो ओटीपी टोल-फ्री सेवा 1800-11-6870। कृपया अपना एसएमएस बोलें या भेजें।'
          : 'सुनो ओटीपी टोल-फ्री सेवा 1800-11-6870. कृपया तुमचा एसएमएस बोला किंवा पाठवा.';
        setPhoneScreen('IVR 1800-11-6870', 'Listening for SMS...', false);
        speak(prompt, state.language);
      }
    });
  });

  document.getElementById('kpCallBtn').addEventListener('click', () => {
    playDtmf('5');
    if (state.activeSession?.callState === 'ringing') {
      setPhoneScreen(`On Call: ${state.activeSession.operatorName}`, 'Ask for secret words', false);
      const script = state.activeSession.handshake[state.language] || state.activeSession.handshake.mr;
      speak(script, state.language);
    } else {
      setPhoneScreen('1800-11-6870', 'Toll-Free Shield Active', false);
      const msg = state.language === 'hi'
        ? 'सुनो ओटीपी में आपका स्वागत है। मराठी के लिए 1 दबाएं, हिन्दी के लिए 2 दबाएं।'
        : 'सुनो ओटीपी मध्ये तुमचे स्वागत आहे. मराठीसाठी १ दाबा, हिन्दीसाठी २ दाबा.';
      speak(msg, state.language);
    }
  });

  document.getElementById('kpReplayBtn').addEventListener('click', () => {
    if (state.lastVerdict) {
      speak(state.lastVerdict.spoken[state.language] || state.lastVerdict.spoken.mr, state.language);
    } else if (state.activeSession) {
      speak(state.activeSession.handshake[state.language], state.language);
    }
  });

  document.getElementById('kpEndBtn').addEventListener('click', () => {
    playToneSequence([{ freq: 420, dur: 0.2, vol: 0.08 }]);
    setPhoneScreen('Call Ended', 'Stay safe with SunoOTP', false);
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  });
}

// --- BOOTSTRAP ---
async function init() {
  bindEvents();
  if ('speechSynthesis' in window) {
    window.speechSynthesis.getVoices();
  }
  const [{ sessions }, { presets }] = await Promise.all([
    api('/api/sessions'),
    api('/api/sms-presets')
  ]);
  state.sessions = sessions;
  state.activeSession = sessions[0] || null;
  state.presets = presets;
  renderSessionSwitcher();
  renderPresets();
  renderLanguageUi();
}

init().catch((err) => {
  console.error('Failed to initialize SunoOTP:', err);
});
