/**
 * SunoOTP SMS Risk Verdict Engine
 * Classifies incoming English/Hinglish SMS messages into:
 *  - SAFE_PORTAL_OTP: Welfare/government portal login or eKYC OTP
 *  - DANGER_FINANCIAL: Bank debit, UPI mandate, card/CVV, or money transfer OTP
 *  - SUSPICIOUS_CAUTION: Phishing links, KYC-block scams, or task mismatch
 */

const FINANCIAL_DANGER_RULES = [
  { pattern: /\b(debited|debit|withdrawn|withdrawal|spent|charged|deducted)\b/i, weight: 4, label: 'Account debit' },
  { pattern: /\b(upi\s*(mandate|autopay|collect|pay|pin)|autopay|e-?mandate|standing\s*instruction)\b/i, weight: 5, label: 'UPI mandate / AutoPay' },
  { pattern: /\b(transfer|neft|imps|rtgs|remittance|beneficiary|payee)\b/i, weight: 4, label: 'Money transfer' },
  { pattern: /\b(cvv|atm\s*pin|mpin|card\s*ending|credit\s*card|debit\s*card|netbanking)\b/i, weight: 4, label: 'Card / Banking credentials' },
  { pattern: /\b(rs\.?|inr|₹)\s*[\d,]+(\.\d{1,2})?/i, weight: 3, label: 'Monetary amount' },
  { pattern: /\b(a\/c|acct|account\s*(no|number|xx\d+))\b/i, weight: 2, label: 'Bank account reference' },
  { pattern: /\b(sbi|hdfc|icici|axis|kotak|bob|pnb|canara|union\s*bank|paytm|phonepe|gpay)\b/i, weight: 2, label: 'Bank or payment app' }
];

const PHISHING_CAUTION_RULES = [
  { pattern: /(bit\.ly|tinyurl|rb\.gy|cutt\.ly|is\.gd|http:\/\/)/i, weight: 4, label: 'Shortened or suspicious link' },
  { pattern: /\b(blocked|suspended|deactivated|expire[sd]?|freeze|frozen|penalty)\b/i, weight: 3, label: 'Urgency / account block threat' },
  { pattern: /\b(lottery|winner|prize|cashback|reward|claim\s*now)\b/i, weight: 4, label: 'Reward / lottery lure' },
  { pattern: /\b(anydesk|teamviewer|quicksupport|rustdesk)\b/i, weight: 5, label: 'Remote screen-sharing app' }
];

const SAFE_PORTAL_RULES = [
  { pattern: /\b(pm-?kisan|pmkisan)\b/i, weight: 4, label: 'PM-Kisan portal', taskTag: 'pm-kisan' },
  { pattern: /\b(e-?kyc|ekyc|aadhaar|uidai)\b/i, weight: 3, label: 'Aadhaar / eKYC verification', taskTag: 'ekyc' },
  { pattern: /\b(scholarship|nsp|mahadbt|post-?matric)\b/i, weight: 4, label: 'Scholarship portal', taskTag: 'scholarship' },
  { pattern: /\b(ration|nfsa|pds|epos)\b/i, weight: 4, label: 'Ration / PDS portal', taskTag: 'ration' },
  { pattern: /\b(pmfby|crop\s*insurance|fasal\s*bima)\b/i, weight: 4, label: 'Crop Insurance (PMFBY)', taskTag: 'crop-insurance' },
  { pattern: /\b(csc|digital\s*seva|digilocker|gov\.in|nic\.in|portal\s*login|login\s*otp|form\s*submission)\b/i, weight: 3, label: 'Government / CSC portal', taskTag: 'csc' }
];

function extractOtp(text) {
  // Look for 4 to 8 digit OTP near OTP/code/passcode keywords first
  const contextual = text.match(/(?:otp|code|pin|passcode|verification)\s*(?:is|:|-)?\s*(\d{4,8})\b/i);
  if (contextual) return contextual[1];
  const reverseContextual = text.match(/\b(\d{4,8})\s*(?:is\s*(?:your|the)\s*(?:otp|code|verification))/i);
  if (reverseContextual) return reverseContextual[1];
  const fallback = text.match(/\b(\d{4,6})\b/);
  return fallback ? fallback[1] : null;
}

function extractAmount(text) {
  const match = text.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i);
  return match ? `₹${match[1]}` : null;
}

function detectTaskTag(taskName = '') {
  const t = taskName.toLowerCase();
  if (t.includes('kisan')) return 'pm-kisan';
  if (t.includes('scholar') || t.includes('mahadbt') || t.includes('nsp')) return 'scholarship';
  if (t.includes('ration') || t.includes('nfsa')) return 'ration';
  if (t.includes('crop') || t.includes('fasal') || t.includes('pmfby') || t.includes('insurance')) return 'crop-insurance';
  if (t.includes('ekyc') || t.includes('kyc') || t.includes('aadhaar')) return 'ekyc';
  return null;
}

function analyzeSms(smsText, session = null) {
  const text = String(smsText || '').trim();
  if (!text) {
    return {
      verdict: 'SUSPICIOUS_CAUTION',
      riskLevel: 'caution',
      confidence: 0,
      otp: null,
      amount: null,
      portalName: null,
      reasons: ['No SMS text provided'],
      spoken: buildSpokenVerdict('SUSPICIOUS_CAUTION', { language: session?.language || 'mr' })
    };
  }

  let dangerScore = 0;
  let cautionScore = 0;
  let safeScore = 0;
  const dangerReasons = [];
  const cautionReasons = [];
  const safeReasons = [];
  const detectedTags = new Set();

  for (const rule of FINANCIAL_DANGER_RULES) {
    if (rule.pattern.test(text)) {
      dangerScore += rule.weight;
      dangerReasons.push(rule.label);
    }
  }

  for (const rule of PHISHING_CAUTION_RULES) {
    if (rule.pattern.test(text)) {
      cautionScore += rule.weight;
      cautionReasons.push(rule.label);
    }
  }

  for (const rule of SAFE_PORTAL_RULES) {
    if (rule.pattern.test(text)) {
      safeScore += rule.weight;
      safeReasons.push(rule.label);
      if (rule.taskTag) detectedTags.add(rule.taskTag);
    }
  }

  const otp = extractOtp(text);
  const amount = extractAmount(text);
  const sessionTaskTag = session ? detectTaskTag(session.task) : null;
  const taskMatchesSession = sessionTaskTag ? detectedTags.has(sessionTaskTag) : false;

  // Determine verdict: Financial danger ALWAYS overrides portal signals
  let verdict = 'SUSPICIOUS_CAUTION';
  let riskLevel = 'caution';
  let reasons = [];

  if (dangerScore >= 4 || (dangerScore >= 2 && amount)) {
    verdict = 'DANGER_FINANCIAL';
    riskLevel = 'danger';
    reasons = dangerReasons;
    if (session && session.task) {
      reasons.push(`Does NOT match logged task: ${session.task}`);
    }
  } else if (cautionScore >= 3) {
    verdict = 'SUSPICIOUS_CAUTION';
    riskLevel = 'caution';
    reasons = cautionReasons;
  } else if (safeScore >= 3 && dangerScore === 0) {
    // Check if there's an obvious task mismatch with an active session
    if (session && sessionTaskTag && detectedTags.size > 0 && !taskMatchesSession && !detectedTags.has('ekyc') && !detectedTags.has('csc')) {
      verdict = 'SUSPICIOUS_CAUTION';
      riskLevel = 'caution';
      reasons = [
        ...safeReasons,
        `Task mismatch: SMS is not for "${session.task}"`
      ];
    } else {
      verdict = 'SAFE_PORTAL_OTP';
      riskLevel = 'safe';
      reasons = safeReasons;
      if (taskMatchesSession && session) {
        reasons.push(`Matches active session: ${session.task}`);
      }
    }
  } else {
    verdict = 'SUSPICIOUS_CAUTION';
    riskLevel = 'caution';
    reasons = safeReasons.length > 0
      ? [...safeReasons, 'Not enough context to confirm safety']
      : ['Unrecognized SMS sender or purpose'];
  }

  const portalName = safeReasons[0] || (dangerReasons.includes('Bank or payment app') ? 'Bank / UPI' : null);
  const spoken = buildSpokenVerdict(verdict, {
    language: session?.language || 'mr',
    otp,
    amount,
    portalName,
    task: session?.task || null,
    operatorName: session?.operatorName || null
  });

  const total = Math.max(1, dangerScore + cautionScore + safeScore);
  const confidence = Math.min(
    0.99,
    Math.round(
      ((verdict === 'DANGER_FINANCIAL' ? dangerScore : verdict === 'SAFE_PORTAL_OTP' ? safeScore : Math.max(cautionScore, 2)) /
        total) *
        100
    ) / 100
  );

  return {
    verdict,
    riskLevel,
    confidence,
    otp,
    amount,
    portalName,
    reasons,
    scores: {
      safe: safeScore,
      caution: cautionScore,
      danger: dangerScore
    },
    spoken
  };
}

function buildSpokenVerdict(verdict, ctx) {
  const { otp, amount, portalName, task } = ctx;
  const otpPartMr = otp ? `OTP क्रमांक ${otp.split('').join(' ')} ` : 'हा OTP ';
  const otpPartHi = otp ? `OTP नंबर ${otp.split('').join(' ')} ` : 'यह OTP ';
  const amountPartMr = amount ? `${amount} रुपये ` : 'पैसे ';
  const amountPartHi = amount ? `${amount} रुपये ` : 'पैसे ';
  const taskPartMr = task ? `${task} ` : (portalName || 'सरकारी पोर्टल ');
  const taskPartHi = task ? `${task} ` : (portalName || 'सरकारी पोर्टल ');

  if (verdict === 'SAFE_PORTAL_OTP') {
    return {
      mr: `निश्चिंत राहा. ${otpPartMr}फक्त ${taskPartMr}लॉगिनसाठी आहे. यातून कोणतेही पैसे कापले जाणार नाहीत. तुम्ही हा OTP ऑपरेटरला सांगू शकता.`,
      hi: `चिंता न करें। ${otpPartHi}सिर्फ ${taskPartHi}लॉगिन के लिए है। इससे कोई पैसा नहीं कटेगा। आप यह OTP ऑपरेटर को बता सकते हैं।`,
      en: `Calm Go-Ahead: ${otp ? `OTP ${otp}` : 'This OTP'} is only for ${task || portalName || 'portal'} verification. No money will be debited. You may share it with your verified operator.`
    };
  }

  if (verdict === 'DANGER_FINANCIAL') {
    return {
      mr: `सावधान! धोक्याचा इशारा! हा ${amountPartMr}बँकेतून किंवा UPI मधून कापण्याचा OTP आहे! हा नंबर कोणालाही सांगू नका! लगेच फोन ठेवा!`,
      hi: `सावधान! खतरा है! यह आपके खाते से ${amountPartHi}काटने या UPI पेमेंट का OTP है! यह नंबर किसी को न बताएं! तुरंत फोन काट दें!`,
      en: `URGENT ALARM: This OTP authorizes a bank debit or UPI payment${amount ? ` of ${amount}` : ''}! DO NOT SHARE this number! Hang up immediately!`
    };
  }

  return {
    mr: `थांबा आणि तपासा. हा मेसेज संशयास्पद वाटतो किंवा तुमच्या कामाशी जुळत नाही. गुप्त शब्द विचारल्याशिवाय आणि खात्री केल्याशिवाय OTP सांगू नका.`,
    hi: `रुकें और जांचें। यह संदेश संदिग्ध लगता है या आपके काम से मेल नहीं खाता। गुप्त शब्द पूछे बिना और पक्का किए बिना OTP न बताएं।`,
    en: `Caution: This message looks suspicious or does not match your logged task. Do not share any OTP until you verify the caller's secret words.`
  };
}

module.exports = {
  analyzeSms,
  extractOtp,
  extractAmount
};
