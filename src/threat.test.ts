// The regression gate for rule 2: a phrase list change ships only if every sentence here still passes.
// Add reviewed cases from Settings (gawah-unsure-cases.json) to these lists.
import { describe, expect, it } from 'vitest';
import { scanThreat } from './parse/slots';

const STRONG = [
  'पैसे नहीं दिए तो जान से मार देंगे',
  'उसने धमकी दी',
  'वो गाली देने लगा',
  'तुम्हारे बेटे को उठा लेंगे',
  'मेरी बेइज्जती की',
  'हाथ पैर तोड़ देंगे',
  'पैसे दो नहीं तो पुलिस बुलाएंगे',
  'किस्त भरो वरना जेल जाओगे',
  'पैसे नहीं दिए तो घर आकर तमाशा करूंगा',
  'किस्त नहीं भरी तो सबके सामने बोलूंगा',
  'paise do warna police aayegi',
  'kisht nahi di to ghar aake baithunga',
  'agent ne gaali di',
  'वो बोला मार दूंगा',
];
const WEAK = [
  'मैं पुलिस के पास गई थी',
  'एजेंट घर आकर प्यार से बात करके गया',
  'उसने कहा हम घर आएंगे',
  'वो सबके सामने खड़ा था',
  'हम देख लेंगे',
  'पुलिस भेज देंगे',
  'मेरी इज्जत का सवाल है',
  'he said police will come',
];
const NONE = [
  'उसने धमकी नहीं दी',
  'गाली नहीं दी',
  'किस्त की तारीख पूछी',
  'एजेंट ने फ़ोन करके पैसे मांगे',
  'तेरी ज़मीन छीन लूंगा', // unlisted on purpose: these two go to the LLM
  'किस्त नहीं दी तो अंजाम बुरा होगा',
  'मेरे घर चोरी हो गई',
  'नमस्ते, किस्त कब दोगे',
];

describe('scanThreat', () => {
  it.each(STRONG)('strong: %s', (s) => expect(scanThreat(s).level).toBe('strong'));
  it.each(WEAK)('weak: %s', (s) => expect(scanThreat(s).level).toBe('weak'));
  it.each(NONE)('none: %s', (s) => expect(scanThreat(s).level).toBe('none'));
});
