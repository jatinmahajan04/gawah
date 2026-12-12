import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearDebugQueue,
  hear,
  isDebugMode,
  onListeningChange,
  pushDebugLowConfidence,
  pushDebugSilence,
  pushDebugText,
} from './input';
import { listen, normalizeAlternatives } from './listen';
import { chunkText, hardCapMs, safetyTimeoutMs, speak } from './speak';

function stubWindow(search: string, extra: Record<string, unknown> = {}) {
  vi.stubGlobal('window', { location: { search }, ...extra });
}

afterEach(() => {
  clearDebugQueue();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('isDebugMode', () => {
  it('is false in node without window', () => {
    expect(isDebugMode()).toBe(false);
  });
  it('reads ?debug=1', () => {
    stubWindow('?debug=1');
    expect(isDebugMode()).toBe(true);
    stubWindow('?debug=0');
    expect(isDebugMode()).toBe(false);
  });
});

describe('debug input bus', () => {
  beforeEach(() => stubWindow('?debug=1'));

  it('resolves the pending hear with pushed text at confidence 1', async () => {
    const h = hear();
    pushDebugText('हाँ');
    expect(await h.result).toEqual({ kind: 'speech', alternatives: [{ transcript: 'हाँ', confidence: 1 }] });
  });

  it('low confidence push gives 0.3', async () => {
    const h = hear();
    pushDebugLowConfidence('अं');
    expect(await h.result).toEqual({ kind: 'speech', alternatives: [{ transcript: 'अं', confidence: 0.3 }] });
  });

  it('silence only when pushed, never on its own', async () => {
    vi.useFakeTimers();
    const h = hear({ silenceMs: 10 });
    let settled = false;
    void h.result.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(60000);
    expect(settled).toBe(false);
    pushDebugSilence();
    expect(await h.result).toEqual({ kind: 'silence' });
  });

  it('buffers pushes made before hear, in order', async () => {
    pushDebugText('एक');
    pushDebugText('दो');
    expect((await hear().result).kind).toBe('speech');
    const r = await hear().result;
    expect(r.kind === 'speech' && r.alternatives[0].transcript).toBe('दो');
  });

  it('abort resolves aborted and the next push goes to the next hear', async () => {
    const a = hear();
    a.abort();
    a.abort(); // idempotent
    expect(await a.result).toEqual({ kind: 'aborted' });
    const b = hear();
    pushDebugText('नहीं');
    const r = await b.result;
    expect(r.kind === 'speech' && r.alternatives[0].transcript).toBe('नहीं');
  });

  it('emits listening on/off', async () => {
    const events: boolean[] = [];
    const off = onListeningChange((l) => events.push(l));
    const h = hear();
    pushDebugText('ठीक है');
    await h.result;
    off();
    hear().abort();
    expect(events).toEqual([true, false]);
  });
});

describe('outside debug mode', () => {
  it('drops pushes when nothing is listening and reports unsupported mic as error', async () => {
    stubWindow('');
    pushDebugText('stale');
    expect(await hear().result).toEqual({ kind: 'error', error: 'not-supported' });
  });

  it('a push answers an active mic hear (on-screen buttons)', async () => {
    const instances: FakeRec[] = [];
    stubWindow('', { SpeechRecognition: makeFakeRec(instances) });
    const h = hear();
    pushDebugText('हाँ');
    const r = await h.result;
    expect(r.kind).toBe('speech');
    expect(instances[0].aborted).toBe(true);
  });
});

// ---- listen() with a fake recognizer --------------------------------------

type FakeRec = {
  lang: string;
  maxAlternatives: number;
  aborted: boolean;
  onresult: ((ev: unknown) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  onspeechstart: (() => void) | null;
};

function makeFakeRec(instances: FakeRec[]) {
  return class {
    lang = '';
    maxAlternatives = 1;
    aborted = false;
    onresult = null;
    onerror = null;
    onend = null;
    onspeechstart = null;
    constructor() {
      instances.push(this as unknown as FakeRec);
    }
    start() {}
    stop() {}
    abort() {
      this.aborted = true;
    }
  };
}

function resultEvent(alts: [string, number][]) {
  const res = Object.assign(alts.map(([transcript, confidence]) => ({ transcript, confidence })), { isFinal: true });
  return { resultIndex: 0, results: [res] };
}

describe('listen', () => {
  it('sorts alternatives and maps all-zero confidence to 0.75', async () => {
    const inst: FakeRec[] = [];
    stubWindow('', { webkitSpeechRecognition: makeFakeRec(inst) });
    const h = listen();
    expect(inst[0].lang).toBe('hi-IN');
    expect(inst[0].maxAlternatives).toBe(3);
    inst[0].onresult!(resultEvent([['a', 0], ['b', 0]]));
    const r = await h.result;
    expect(r).toEqual({ kind: 'speech', alternatives: [{ transcript: 'a', confidence: 0.75 }, { transcript: 'b', confidence: 0.75 }] });
  });

  it('keeps genuine low confidence and sorts desc', () => {
    expect(normalizeAlternatives([{ transcript: 'x', confidence: 0.2 }, { transcript: 'y', confidence: 0.4 }, { transcript: ' ', confidence: 0 }]))
      .toEqual([{ transcript: 'y', confidence: 0.4 }, { transcript: 'x', confidence: 0.2 }]);
  });

  it('maps errors and resolves only once', async () => {
    const inst: FakeRec[] = [];
    stubWindow('', { SpeechRecognition: makeFakeRec(inst) });
    const a = listen();
    inst[0].onerror!({ error: 'no-speech' });
    expect(await a.result).toEqual({ kind: 'silence' });
    const b = listen();
    inst[1].onerror!({ error: 'aborted' });
    expect(await b.result).toEqual({ kind: 'aborted' });
    const c = listen();
    const onend = inst[2].onend!;
    inst[2].onerror!({ error: 'network' });
    onend();
    expect(await c.result).toEqual({ kind: 'error', error: 'network' });
    expect(inst[2].onend).toBeNull();
  });

  it('noise (speech started, then end with no result) and an empty result are unclear, not silence', async () => {
    const inst: FakeRec[] = [];
    stubWindow('', { SpeechRecognition: makeFakeRec(inst) });
    const a = listen();
    inst[0].onspeechstart!();
    inst[0].onend!();
    expect(await a.result).toEqual({ kind: 'speech', alternatives: [] });
    const b = listen();
    inst[1].onresult!(resultEvent([[' ', 0.9]]));
    expect(await b.result).toEqual({ kind: 'speech', alternatives: [] });
    const c = listen();
    inst[2].onend!();
    expect(await c.result).toEqual({ kind: 'silence' });
  });

  it('times out to silence', async () => {
    vi.useFakeTimers();
    const inst: FakeRec[] = [];
    stubWindow('', { SpeechRecognition: makeFakeRec(inst) });
    const h = listen({ silenceMs: 8000 });
    await vi.advanceTimersByTimeAsync(8000);
    expect(await h.result).toEqual({ kind: 'silence' });
    expect(inst[0].aborted).toBe(true);
  });
});

describe('speak', () => {
  it('resolves without speech APIs', async () => {
    vi.useFakeTimers();
    stubWindow('');
    const p = speak('नमस्ते');
    await vi.advanceTimersByTimeAsync(1200 + 90 * 6);
    await expect(p).resolves.toBeUndefined();
  });

  it('resolves within 50 ms in debug mode', async () => {
    vi.useFakeTimers();
    stubWindow('?debug=1');
    const p = speak('यह एक लंबा वाक्य है।'.repeat(10));
    await vi.advanceTimersByTimeAsync(50);
    await expect(p).resolves.toBeUndefined();
  });

  it('past the estimate it waits while the engine still speaks, and never past the hard cap', async () => {
    vi.useFakeTimers();
    const text = 'आपने 2 शिकायतें भेजी हैं।';
    const synth = {
      speaking: false,
      pending: false,
      cancelled: 0,
      utterances: [] as { onend: (() => void) | null }[],
      getVoices: () => [{ lang: 'hi-IN' }],
      speak(u: { onend: (() => void) | null }) {
        this.utterances.push(u);
        this.speaking = true;
      },
      cancel() {
        this.cancelled++;
        this.speaking = false;
      },
    };
    class Utterance {
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      text: string;
      constructor(text: string) {
        this.text = text;
      }
    }
    stubWindow('', { speechSynthesis: synth, SpeechSynthesisUtterance: Utterance });
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance);

    // onend lost, engine still speaking past the estimate: keeps waiting; resolves once it stops.
    let resolved = false;
    void speak(text).then(() => (resolved = true));
    await vi.advanceTimersByTimeAsync(safetyTimeoutMs(text) + 1000);
    expect(resolved).toBe(false);
    synth.speaking = false;
    await vi.advanceTimersByTimeAsync(250);
    expect(resolved).toBe(true);
    expect(synth.cancelled).toBe(1); // only the cancel at the start of speak()

    // Engine stuck "speaking": the hard cap resolves and stops the speech.
    resolved = false;
    void speak(text).then(() => (resolved = true));
    await vi.advanceTimersByTimeAsync(hardCapMs(text) - 500);
    expect(resolved).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(resolved).toBe(true);
    expect(synth.speaking).toBe(false);
  });

  it('chunks long text on । and .', () => {
    const long = 'यह पहला वाक्य है। '.repeat(20);
    const chunks = chunkText(long);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= 160 && c.endsWith('।'))).toBe(true);
    expect(chunkText('छोटा.')).toEqual(['छोटा.']);
  });
});

describe('long answers', () => {
  it('joins the phrases she said with pauses into one answer, with last-phrase variants', async () => {
    const { combineSegments } = await import('./listen');
    const alts = combineSegments(
      [
        [{ transcript: 'एजेंट ने मुझे', confidence: 0.9 }],
        [
          { transcript: 'दो महीने पहले धमकी दी', confidence: 0.7 },
          { transcript: 'दो महीने पहले धमकी दिया', confidence: 0.5 },
        ],
      ],
      '',
    );
    expect(alts[0]).toEqual({ transcript: 'एजेंट ने मुझे दो महीने पहले धमकी दी', confidence: 0.8 });
    expect(alts[1].transcript).toBe('एजेंट ने मुझे दो महीने पहले धमकी दिया');
    expect(combineSegments([], 'अधूरी बात')[0].transcript).toBe('अधूरी बात');
    expect(combineSegments([], '')).toEqual([]);
  });
});
