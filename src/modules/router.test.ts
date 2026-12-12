import { describe, expect, it } from 'vitest';
import { routeComplaint } from './router';
import { MODULES } from './registry';

const id = (t: string) => {
  const r = routeComplaint(t);
  return r.kind === 'module' ? r.module.id : r.kind;
};

describe('router', () => {
  it.each([
    ['कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे, और मेरे भाई को भी फ़ोन किया।', 'loan-recovery'],
    ['सवेरा फाइनेंस वाले रोज़ फ़ोन करते हैं', 'loan-recovery'],
    ['EMI के लिए धमकी दी', 'loan-recovery'],
    ['उसने कहा पुलिस ले जाएंगे', 'loan-recovery'],
    ['लोन वाले ने राशन कार्ड छीन लिया', 'loan-recovery'],
    ['कोटेदार ने इस महीने अनाज कम दिया', 'pds-ration'],
    ['राशन वाले ने राशन नहीं दिया', 'pds-ration'],
    ['ration nahi mila is mahine', 'pds-ration'],
    ['मेरी गली की लाइट महीने भर से खराब है', 'general'],
    ['थाने वालों ने रिपोर्ट नहीं लिखी', 'general'],
    ['शिकायत करनी है', 'vague'],
    ['मुझे मदद चाहिए', 'vague'],
    ['आज मौसम कैसा है बताओ ज़रा', 'unknown'],
  ])('%s -> %s', (t, expected) => {
    expect(id(t)).toBe(expected);
  });

  it('tries every recognition alternative', () => {
    const r = routeComplaint([
      { transcript: 'कोटे दार ने कम दिया', confidence: 0.8 },
      { transcript: 'कोटेदार ने अनाज कम दिया', confidence: 0.6 },
    ]);
    expect(r.kind === 'module' && r.module.id).toBe('pds-ration');
  });

  it('every module declares a route that never names the party complained about', () => {
    for (const m of MODULES) {
      expect(m.route.length).toBeGreaterThan(0);
      for (const d of m.route) expect(d.en.toLowerCase()).not.toMatch(/lender|dealer|shop owner/);
    }
  });

  it('the ration module is complete but held in reserve', () => {
    const r = MODULES.find((m) => m.id === 'pds-ration')!;
    expect(r.status).toBe('reserve');
    expect(r.fields.length).toBeGreaterThan(2);
    expect(r.rules.length).toBeGreaterThan(0);
  });
});

describe('router: shared words', () => {
  it('a ration dealer asking for money stays a ration complaint', () => {
    expect(id('कोटेदार ने अनाज के बदले पैसे मांगे')).toBe('pds-ration');
  });
});
