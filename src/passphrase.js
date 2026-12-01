const crypto = require('crypto');

const COLORS = [
  { en: 'Neela', hi: 'नीला', mr: 'निळा', meaning: 'Blue' },
  { en: 'Peela', hi: 'पीला', mr: 'पिवळा', meaning: 'Yellow' },
  { en: 'Hara', hi: 'हरा', mr: 'हिरवा', meaning: 'Green' },
  { en: 'Laal', hi: 'लाल', mr: 'लाल', meaning: 'Red' },
  { en: 'Safed', hi: 'सफेद', mr: 'पांढरा', meaning: 'White' },
  { en: 'Kesari', hi: 'केसरी', mr: 'भगवा', meaning: 'Saffron' }
];

const NOUNS = [
  { en: 'Hathi', hi: 'हाथी', mr: 'हत्ती', meaning: 'Elephant' },
  { en: 'Mor', hi: 'मोर', mr: 'मोर', meaning: 'Peacock' },
  { en: 'Kamal', hi: 'कमल', mr: 'कमळ', meaning: 'Lotus' },
  { en: 'Suraj', hi: 'सूरज', mr: 'सूर्य', meaning: 'Sun' },
  { en: 'Tara', hi: 'तारा', mr: 'तारा', meaning: 'Star' },
  { en: 'Aam', hi: 'आम', mr: 'आंबा', meaning: 'Mango' },
  { en: 'Sher', hi: 'शेर', mr: 'सिंह', meaning: 'Lion' },
  { en: 'Nadi', hi: 'नदी', mr: 'नदी', meaning: 'River' }
];

const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

function toDevanagariDigits(numStr) {
  return String(numStr)
    .split('')
    .map((ch) => (ch >= '0' && ch <= '9' ? DEVANAGARI_DIGITS[Number(ch)] : ch))
    .join('');
}

/**
 * Generates a spoken passphrase easy to pronounce and remember in Marathi and Hindi.
 * Example: "Neela Hathi 42" / "नीला हाथी 42" / "निळा हत्ती ४२"
 */
function generatePassphrase() {
  const color = COLORS[crypto.randomInt(0, COLORS.length)];
  const noun = NOUNS[crypto.randomInt(0, NOUNS.length)];
  const number = crypto.randomInt(11, 99);
  const numDevanagari = toDevanagariDigits(number);

  return {
    code: `${color.en} ${noun.en} ${number}`,
    hi: `${color.hi} ${noun.hi} ${number}`,
    mr: `${color.mr} ${noun.mr} ${numDevanagari}`,
    ttsHi: `${color.hi} ${noun.hi} ${number}`,
    ttsMr: `${color.mr} ${noun.mr} ${number}`,
    number: String(number),
    tokens: [
      color.en.toLowerCase(),
      color.hi,
      color.mr,
      noun.en.toLowerCase(),
      noun.hi,
      noun.mr,
      String(number),
      numDevanagari
    ]
  };
}

/**
 * Checks whether a caller's spoken or typed phrase matches the session passphrase.
 */
function verifyPassphrase(sessionPassphrase, callerInput) {
  if (!callerInput || !sessionPassphrase) {
    return { matched: false, score: 0, reason: 'Empty input' };
  }
  const normalized = String(callerInput).trim().toLowerCase();
  const expectedEn = sessionPassphrase.code.toLowerCase();
  const expectedHi = sessionPassphrase.hi.toLowerCase();
  const expectedMr = sessionPassphrase.mr.toLowerCase();

  if (
    normalized === expectedEn ||
    normalized === expectedHi ||
    normalized === expectedMr
  ) {
    return { matched: true, score: 1, reason: 'Exact passphrase match' };
  }

  // Allow partial/fuzzy match if at least 2 of the 3 parts (color, noun, number) match
  const partsEn = expectedEn.split(' ');
  const partsHi = expectedHi.split(' ');
  const partsMr = expectedMr.split(' ');

  let hits = 0;
  for (let i = 0; i < 3; i++) {
    const candidates = [partsEn[i], partsHi[i], partsMr[i]].filter(Boolean);
    if (i === 2 && sessionPassphrase.number) {
      candidates.push(sessionPassphrase.number);
    }
    if (candidates.some((c) => normalized.includes(c))) {
      hits++;
    }
  }

  if (hits >= 2 && normalized.includes(sessionPassphrase.number)) {
    return { matched: true, score: hits / 3, reason: 'Passphrase verified' };
  }

  return {
    matched: false,
    score: hits / 3,
    reason: 'Passphrase did not match the secret words'
  };
}

module.exports = {
  generatePassphrase,
  verifyPassphrase,
  toDevanagariDigits
};
