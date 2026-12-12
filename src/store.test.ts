import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CallRecord, Complaint, PromiseRecord, StoreData } from './types';
import {
  STORE_KEY,
  answerQuestion,
  clearStore,
  loadStore,
  nextSeq,
  saveCall,
  saveComplaint,
  savePromise,
  speakableRef,
  updateCall,
} from './store';
import { buildComplaint } from './complaint';
import { checkRules } from './rules';

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    map: m,
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

let ls: ReturnType<typeof memoryStorage>;
beforeEach(() => {
  ls = memoryStorage();
  vi.stubGlobal('localStorage', ls);
  clearStore();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const now = new Date(2026, 10, 29, 12, 0);

function complaint(seq: number, status: Complaint['status'] = 'भेजी गई (डेमो)', at = now): Complaint {
  const slots = { lender: 'सवेरा फाइनेंस', datetime: { date: '2026-11-28', hour: 22, minute: 0, ampmKnown: true, text: '' } };
  return buildComplaint({ slots, rules: checkRules({ ...slots, transcript: 'धमकी दी' }), now: at, seq, source: 'spoken', status });
}

const promise = (id: string, amount: number, date: string, createdAt: string): PromiseRecord => ({
  id,
  amount,
  date,
  text: '',
  confirmed: true,
  createdAt,
});

const call = (id: string): CallRecord => ({
  id,
  scenario: 'B',
  lender: 'सवेरा फाइनेंस',
  startedAt: '2026-11-28T21:15',
  transcript: [],
  rules: checkRules({ datetime: { hour: 21, minute: 15, ampmKnown: true, text: '' }, transcript: 'घर आकर सबके सामने बेइज़्ज़ती करेंगे' }),
});

describe('persistence', () => {
  it('starts empty and saves under gawah:v1', () => {
    expect(loadStore()).toEqual({ complaints: [], calls: [], promises: [], records: [] });
    saveComplaint(complaint(1));
    expect(ls.map.has(STORE_KEY)).toBe(true);
    expect(loadStore().complaints).toHaveLength(1);
  });

  it('saves calls, promises and patches calls', () => {
    saveCall(call('B-1'));
    savePromise(promise('p1', 2000, '2026-12-05', '2026-11-28T15:46:00.000Z'));
    updateCall('B-1', { promiseId: 'p1', complaintRef: 'GW-20261129-001' });
    const d = loadStore();
    expect(d.calls[0]).toMatchObject({ id: 'B-1', promiseId: 'p1', complaintRef: 'GW-20261129-001' });
    expect(d.promises).toHaveLength(1);
  });

  it('saving the same id again replaces it', () => {
    saveCall(call('B-1'));
    saveCall({ ...call('B-1'), lender: 'x' });
    expect(loadStore().calls).toHaveLength(1);
    expect(loadStore().calls[0].lender).toBe('x');
  });

  it('nextSeq counts complaints filed that day', () => {
    expect(nextSeq(now)).toBe(1);
    saveComplaint(complaint(1));
    saveComplaint(complaint(2));
    saveComplaint(complaint(1, 'भेजी गई (डेमो)', new Date(2026, 10, 28, 12)));
    expect(nextSeq(now)).toBe(3);
    expect(nextSeq(new Date(2026, 10, 30))).toBe(1);
  });

  it('clearStore empties it', () => {
    saveComplaint(complaint(1));
    clearStore();
    expect(loadStore().complaints).toEqual([]);
    expect(ls.map.has(STORE_KEY)).toBe(false);
  });

  it('corrupt data or a throwing localStorage never throws', () => {
    ls.setItem(STORE_KEY, '{not json');
    expect(loadStore()).toEqual({ complaints: [], calls: [], promises: [], records: [] });
    ls.setItem(STORE_KEY, JSON.stringify({ complaints: 5 }));
    expect(loadStore().complaints).toEqual([]);
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    });
    expect(() => saveComplaint(complaint(1))).not.toThrow();
    expect(loadStore().complaints).toHaveLength(1); // in-memory fallback
  });
});

describe('answerQuestion', () => {
  const data = (complaints: Complaint[] = [], promises: PromiseRecord[] = [], calls: CallRecord[] = []): StoreData => ({
    complaints,
    promises,
    calls,
  });

  it('"मैंने क्या वादा किया था?" reads the latest promise', () => {
    const d = data([], [
      promise('p1', 1000, '2026-11-20', '2026-11-10T10:00:00.000Z'),
      promise('p2', 2000, '2026-12-05', '2026-11-28T15:46:00.000Z'),
    ]);
    expect(answerQuestion('मैंने क्या वादा किया था?', d)).toBe('आपने 5 तारीख तक 2,000 रुपये देने का वादा किया।');
    expect(answerQuestion('maine kya vaada kiya tha', d)).toBe('आपने 5 तारीख तक 2,000 रुपये देने का वादा किया।');
    expect(answerQuestion('मैंने क्या वादा किया था?', data())).toBe('अभी तक कोई वादा रिकॉर्ड नहीं हुआ।');
  });

  it('"कितनी शिकायतें भेजी हैं?" with 0, 1 and N complaints', () => {
    expect(answerQuestion('कितनी शिकायतें भेजी हैं?', data())).toBe('अभी तक कोई शिकायत नहीं भेजी गई।');
    const one = answerQuestion('कितनी शिकायतें भेजी हैं?', data([complaint(1)]));
    expect(one.startsWith('आपने एक शिकायत भेजी है।')).toBe(true);
    const two = answerQuestion('कितनी शिकायतें भेजी हैं?', data([complaint(1), complaint(2)]));
    expect(two.startsWith('आपने 2 शिकायतें भेजी हैं।')).toBe(true);
    expect(two).toContain('सवेरा फाइनेंस');
    expect(two).toContain('GW, 2026 11 29, 0 0 2');
  });

  it('only sent complaints are counted as sent', () => {
    expect(answerQuestion('कितनी शिकायतें भेजी हैं?', data([complaint(1, 'सहेजी गई')]))).toBe(
      'अभी तक कोई शिकायत नहीं भेजी गई। एक शिकायत सहेजी गई है।',
    );
  });

  it('Hinglish: "kitni shikayat bheji hai"', () => {
    expect(answerQuestion('kitni shikayat bheji hai', data([complaint(1)]))).toMatch(/^आपने एक शिकायत भेजी है।/);
  });

  it('latest complaint summary', () => {
    const a = answerQuestion('आख़िरी शिकायत के बारे में बताओ', data([complaint(1)]));
    expect(a).toContain('सवेरा फाइनेंस');
    expect(a).toContain('GW, 2026 11 29, 0 0 1');
  });

  it('questions about calls', () => {
    expect(answerQuestion('कितनी कॉल रिकॉर्ड हुई हैं?', data())).toBe('अभी तक कोई कॉल रिकॉर्ड नहीं हुई।');
    const a = answerQuestion('कितनी कॉल रिकॉर्ड हुई हैं?', data([], [], [call('B-1')]));
    expect(a).toBe('आपकी एक कॉल रिकॉर्ड हुई है। आख़िरी कॉल सवेरा फाइनेंस की थी, उसमें RBI के दो नियम टूटे।');
    expect(answerQuestion('kitni call record hui', data([], [], [call('B-1'), call('B-2')]))).toMatch(/^आपकी 2 कॉल रिकॉर्ड हुई हैं।/);
  });

  it('anything else -> यह मेरे पास नहीं है।', () => {
    expect(answerQuestion('आज मौसम कैसा है?', data())).toBe('यह मेरे पास नहीं है।');
    expect(answerQuestion('', data())).toBe('यह मेरे पास नहीं है।');
    expect(answerQuestion('😀', undefined as never)).toBe('यह मेरे पास नहीं है।');
  });

  it('speakableRef', () => {
    expect(speakableRef('GW-20261129-001')).toBe('GW, 2026 11 29, 0 0 1');
  });
});

describe('ask: what happened to my complaint', () => {
  it('reports where the latest complaint went, its tier, and that the lender was told nothing', async () => {
    const { answerQuestion } = await import('./store');
    const c = {
      ref: 'GW-20261212-001',
      createdAt: '2026-12-12T10:00:00.000Z',
      slots: { lender: 'सवेरा फाइनेंस' },
      rules: [],
      status: 'भेजी गई (डेमो)',
      letterHi: '',
      letterEn: '',
      source: 'spoken',
      verification: { checks: [], grade: 'B', tier: 1, routeHi: ['RBI लोकपाल (शिकायत पोर्टल)', 'माइक्रोफाइनेंस SRO (MFIN, सा-धन)'], routeEn: [] },
    } as const;
    const a = answerQuestion('मेरी शिकायत का क्या हुआ?', { complaints: [c as never], calls: [], promises: [] });
    expect(a).toContain('RBI लोकपाल');
    expect(a).toContain('तेज़ प्रक्रिया');
    expect(a).toContain('लेंडर को आपके बारे में कुछ नहीं बताया गया');
    expect(answerQuestion('कितनी शिकायतें भेजी हैं?', { complaints: [c as never], calls: [], promises: [] })).toContain('एक शिकायत');
  });
});
