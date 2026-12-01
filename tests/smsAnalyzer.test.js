const test = require('node:test');
const assert = require('node:assert/strict');

const { analyzeSms, extractOtp, extractAmount } = require('../src/smsAnalyzer');
const { generatePassphrase, verifyPassphrase } = require('../src/passphrase');

test('extractOtp finds contextual 6-digit OTPs', () => {
  assert.equal(extractOtp('Your OTP for PM-Kisan eKYC is 482910.'), '482910');
  assert.equal(extractOtp('904512 is your OTP for SBI transfer.'), '904512');
});

test('extractAmount parses Rs and INR amounts', () => {
  assert.equal(extractAmount('Rs. 15,000.00 debited from A/c XX4821'), '₹15,000.00');
  assert.equal(extractAmount('UPI mandate of INR 4,999'), '₹4,999');
});

test('analyzeSms returns SAFE_PORTAL_OTP for PM-Kisan eKYC matching session', () => {
  const result = analyzeSms(
    'Dear Farmer, 482910 is your OTP for PM-Kisan eKYC Aadhaar verification on pmkisan.gov.in.',
    { task: 'PM-Kisan eKYC', language: 'mr' }
  );
  assert.equal(result.verdict, 'SAFE_PORTAL_OTP');
  assert.equal(result.riskLevel, 'safe');
  assert.equal(result.otp, '482910');
  assert.ok(result.spoken.mr.includes('पैसे कापले जाणार नाहीत'));
});

test('analyzeSms returns DANGER_FINANCIAL for bank debit even during active CSC session', () => {
  const result = analyzeSms(
    'ALERT: OTP 904512 for Rs. 15,000.00 debit from A/c XX4821 via IMPS transfer.',
    { task: 'PM-Kisan eKYC', language: 'hi' }
  );
  assert.equal(result.verdict, 'DANGER_FINANCIAL');
  assert.equal(result.riskLevel, 'danger');
  assert.equal(result.amount, '₹15,000.00');
  assert.ok(result.spoken.hi.includes('सावधान'));
});

test('analyzeSms returns DANGER_FINANCIAL for UPI AutoPay mandate', () => {
  const result = analyzeSms(
    'Your UPI AutoPay mandate OTP is 331892 to authorize recurring debit of INR 4,999.00.',
    { task: 'Ration Card NFSA eKYC', language: 'mr' }
  );
  assert.equal(result.verdict, 'DANGER_FINANCIAL');
  assert.equal(result.riskLevel, 'danger');
});

test('analyzeSms returns SUSPICIOUS_CAUTION for shortened phishing links', () => {
  const result = analyzeSms(
    'URGENT: Your KYC expired! Account will be blocked. Click http://bit.ly/kyc-99 OTP 551029',
    { task: 'PM-Kisan eKYC', language: 'mr' }
  );
  assert.equal(result.verdict, 'SUSPICIOUS_CAUTION');
  assert.equal(result.riskLevel, 'caution');
});

test('generatePassphrase and verifyPassphrase validate spoken phrases', () => {
  const p = generatePassphrase();
  assert.ok(p.code.split(' ').length === 3);
  assert.equal(verifyPassphrase(p, p.code).matched, true);
  assert.equal(verifyPassphrase(p, p.hi).matched, true);
  assert.equal(verifyPassphrase(p, 'Tell me OTP quickly').matched, false);
});
