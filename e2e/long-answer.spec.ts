import { expect, test } from '@playwright/test';

// A fake Chrome recogniser: in continuous mode it says the scripted phrases with gaps, like a person pausing.
const FAKE = () => {
  type Ev = { resultIndex: number; results: { isFinal: boolean; length: number; 0: { transcript: string; confidence: number } }[] };
  const phrases: [number, string][] = [
    [300, 'कल रात 10 बजे एजेंट ने फ़ोन किया'],
    [1800, 'और कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे'],
  ];
  class FakeRec {
    continuous = false;
    interimResults = false;
    lang = '';
    maxAlternatives = 1;
    onresult: ((e: Ev) => void) | null = null;
    onerror: ((e: { error: string }) => void) | null = null;
    onend: (() => void) | null = null;
    onspeechstart: (() => void) | null = null;
    private timers: number[] = [];
    start() {
      const w = window as unknown as { __recStarts: number; __continuous: boolean[] };
      w.__recStarts = (w.__recStarts ?? 0) + 1;
      (w.__continuous ??= []).push(this.continuous);
      if (!this.continuous) return; // only the long-answer listener is exercised here
      const results: Ev['results'] = [];
      for (const [at, text] of phrases) {
        this.timers.push(
          window.setTimeout(() => {
            this.onspeechstart?.();
            results.push({ isFinal: true, length: 1, 0: { transcript: text, confidence: 0.9 } });
            this.onresult?.({ resultIndex: results.length - 1, results: [...results] });
          }, at),
        );
      }
    }
    stop() {
      this.abort();
    }
    abort() {
      this.timers.forEach(clearTimeout);
    }
  }
  // Newer Chrome has the unprefixed constructor too, and the app prefers it.
  Object.assign(window, { SpeechRecognition: FakeRec, webkitSpeechRecognition: FakeRec });
  // Headless Chrome's speech synthesis never finishes; make Gawah's lines end at once.
  const synth = {
    speaking: false,
    pending: false,
    paused: false,
    getVoices: () => [],
    speak: (u: { onend?: () => void }) => setTimeout(() => u.onend?.(), 10),
    cancel: () => {},
    pause: () => {},
    resume: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    onvoiceschanged: null,
  };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
};

test('a story told with a pause in the middle is heard as one answer, not cut at the first pause', async ({ page }) => {
  await page.addInitScript(FAKE);
  await page.goto('/');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('user-line').first()).toContainText('कल रात 10 बजे एजेंट ने फ़ोन किया और कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे', {
    timeout: 15000,
  });
  // One answer, both phrases: Gawah moves on to the company question, not "what did the agent say".
  await expect(page.getByTestId('caption')).toContainText('किस कंपनी से लोन लिया है?', { timeout: 15000 });
});
