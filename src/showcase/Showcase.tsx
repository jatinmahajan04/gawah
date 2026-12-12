// The one-link showcase: the hour drawn as light, then the real borrower app and the real regulator desk
// as two tabs, the seal of the latest complaint, the route past the lender and the four RBI rules.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Loupe } from '@lucasmarkes/hairline/react';
import App from '../App';
import Regulator from '../components/Regulator';
import { runner } from '../runtime';
import { loadStore } from '../store';
import { checkSeal, receiptsFor } from '../receipts';
import { buildChain, shortHash, verifyChain } from '../evidence';
import { brokenRules } from '../rules';
import { formatDateTimeHi } from '../parse/datetime';
import type { Complaint, EvidenceItem } from '../types';
import type * as Scenes from './scenes';
import './showcase.css';

type Tab = 'phone' | 'desk';

const STEPS = [
  ['She speaks', 'Gawah listens in Hindi and pulls out the hour, the lender and the threat'],
  ['It reads back', 'She hears her complaint in her own words and says yes or no'],
  ['It checks and seals', 'Six checks, an evidence grade, and a seal she never has to see'],
  ['RBI gets it', 'It goes to the Ombudsman and the lender is told nothing'],
  ['It hears the next call', 'On speaker, Gawah announces itself, records and names each broken rule'],
  ['She asks or takes it back', 'Her first words stay, and the desk is warned she may be under pressure'],
];

/** Which step the real app is on right now. */
function stepOf(flow: string | null, state: string, screen: string): number {
  if (flow === 'call') return 4;
  if (flow === 'ask') return 5;
  if (flow === 'complaint') {
    if (state === 'confirm' || state === 'editWhich') return 1;
    if (state === 'consent' || state === 'consentAgain' || state === 'file') return 2;
    if (state === 'filed') return 3;
    return 0;
  }
  if (screen === 'letter') return 3;
  if (screen === 'call') return 4;
  return 0;
}

/** The newest complaint saved in this browser, refreshed while the page is open. */
function useLatest(): Complaint | undefined {
  const [latest, setLatest] = useState<Complaint>();
  useEffect(() => {
    let key = '';
    const read = () => {
      const c = [...loadStore().complaints].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      const next = c ? `${c.ref}:${c.chain?.length ?? 0}` : '';
      if (next !== key) {
        key = next;
        setLatest(c);
      }
    };
    read();
    const t = setInterval(read, 700);
    return () => clearInterval(t);
  }, []);
  return latest;
}

/** What Gawah understood from the latest complaint, beside the phone. */
function Found({ c }: { c?: Complaint }) {
  if (!c)
    return (
      <div className="sx-found sx-found--empty">
        <div className="sx-figure">
          <Loupe label="A magnifying glass waiting for her words" />
        </div>
        <p>What Gawah understands will appear here</p>
        <p className="sx-try">
          Try saying{' '}
          <span lang="hi">“कल रात 10 बजे सवेरा फाइनेंस के एजेंट ने कहा, घर आकर सबके सामने बेइज़्ज़ती करेंगे”</span>
        </p>
      </div>
    );
  const broken = brokenRules(c.rules);
  return (
    <dl className="sx-found" key={c.ref}>
      <div>
        <dt>When</dt>
        <dd lang="hi">{c.slots.datetime ? formatDateTimeHi(c.slots.datetime) : 'पता नहीं'}</dd>
      </div>
      <div>
        <dt>Lender</dt>
        <dd lang="hi">{c.slots.lender ?? 'पता नहीं'}</dd>
      </div>
      {c.slots.agentSaid && (
        <div>
          <dt>What the agent did</dt>
          <dd lang="hi">{c.slots.agentSaid}</dd>
        </div>
      )}
      <div className="sx-found__rules">
        <dt>{broken.length === 1 ? 'One rule broken' : `${broken.length} rules broken`}</dt>
        {broken.map((r) => (
          <dd key={r.id} lang="hi">
            {r.titleHi}
          </dd>
        ))}
      </div>
    </dl>
  );
}

const ITEM: Record<EvidenceItem['kind'], string> = {
  statement: 'उनके शब्द',
  answer: 'उनका जवाब',
  readback: 'पढ़कर सुनाया',
  confirm: 'उनकी हाँ',
  line: 'कॉल की बात',
  audio: 'रिकॉर्डिंग',
  amendment: 'बाद का बदलाव',
  assist: 'AI की मदद',
};

const SAMPLE_AT = '2026-12-11T10:00:00.000Z';
const FORGED = 'एजेंट ने बस EMI याद दिलाया';

/** Build a 3D scene on a canvas once three.js has loaded; without WebGL the page's text carries on alone. */
function useScene<T extends { dispose(): void }>(make: (m: typeof Scenes, cv: HTMLCanvasElement) => T) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState<T>();
  const [failed, setFailed] = useState(false);
  const factory = useRef(make);
  useEffect(() => {
    let live = true;
    let made: T | undefined;
    void import('./scenes')
      .then(async (m) => {
        await m.fontsReady();
        if (!live || !canvas.current) return;
        made = factory.current(m, canvas.current);
        setScene(made);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
      made?.dispose();
      setScene(undefined);
    };
  }, []);
  return { canvas, scene, failed };
}

/** First screen: what Gawah is, over her voice drawn as a field that answers the cursor. */
function Intro({ open }: { open: (t: Tab) => void }) {
  const { canvas } = useScene((m, cv) => m.voiceScene(cv));
  return (
    <section className="sx-intro" id="top" aria-labelledby="sx-hero-head">
      <canvas ref={canvas} className="sx-intro__canvas" role="img" aria-label="Her voice drawn as rings of bars with her words circling. Move over it, or tap." />
      <div className="sx-intro__text">
        <p className="sx-intro__name" lang="hi">
          गवाह
        </p>
        <h1 id="sx-hero-head">She can’t read the form. So she just talks</h1>
        <p className="sx-lead">
          Gawah is a voice witness for microfinance borrowers facing harassment from loan recovery agents. She speaks in Hindi, Gawah checks RBI’s rules, and the complaint goes to the RBI Ombudsman. The lender is never told
        </p>
        <div className="sx-actions">
          <button type="button" className="sx-btn sx-btn--lit" onClick={() => open('phone')}>
            Try her complaint
          </button>
          <button type="button" className="sx-btn sx-btn--night" onClick={() => open('desk')}>
            Open the regulator’s desk
          </button>
        </div>
      </div>
    </section>
  );
}

/** The sealed record of the latest complaint (or a sample one) as a chain to turn, check and try to change. */
function Chain({ c }: { c?: Complaint }) {
  const [cut, setCut] = useState({ head: '', at: -1 });
  const [sample, setSample] = useState<EvidenceItem[]>([]);
  // A verdict belongs to the chain it was checked on; a newer complaint clears it.
  const [checked, setChecked] = useState({ head: '', text: '' });
  useEffect(() => {
    void buildChain([
      { at: SAMPLE_AT, who: 'borrower', kind: 'statement', text: 'घर आकर सबके सामने बेइज़्ज़ती करेंगे' },
      { at: SAMPLE_AT, who: 'borrower', kind: 'answer', text: 'मेरे भाई को भी फ़ोन किया' },
      { at: SAMPLE_AT, who: 'gawah', kind: 'readback', text: 'तीन नियम टूटे। भेज दूँ?' },
      { at: SAMPLE_AT, who: 'borrower', kind: 'confirm', text: 'हाँ, भेज दो' },
    ]).then(setSample);
  }, []);
  const chain = c?.chain?.length ? c.chain : sample;
  const head = chain.at(-1)?.hash;
  const tap = useRef<(i: number) => void>(() => {});
  const { canvas, scene, failed } = useScene((m, cv) => m.chainScene(cv, (i) => tap.current(i)));
  const shown = chain.slice(-5);
  const slabs = () => shown.map((it) => ({ label: ITEM[it.kind], text: it.text, hash: shortHash(it.hash) }));
  const broken = cut.head === head ? cut.at : -1;

  // A demonstration on screen only: the saved complaint is not touched.
  const change = async (i: number) => {
    const at = Math.max(0, Math.min(shown.length - 1, i));
    const forged = await buildChain(shown.map(({ at: when, who, kind, text }, k) => ({ at: when, who, kind, text: k === at ? FORGED : text })));
    scene?.restore();
    scene?.breakAt(at, forged.map((it) => ({ label: ITEM[it.kind], text: it.text, hash: shortHash(it.hash) })));
    setCut({ head: head ?? '', at });
  };
  const restore = () => {
    scene?.restore();
    setCut({ head: '', at: -1 });
  };
  useEffect(() => {
    tap.current = (i) => void change(i);
  });

  useEffect(() => {
    if (!scene || !head) return;
    scene.set(slabs());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, head]);
  const verdict = checked.head === head ? checked.text : '';

  const verify = async () => {
    scene?.sweep();
    const setVerdict = (text: string) => setChecked({ head: head ?? '', text });
    if (c?.chain?.length) {
      const r = await checkSeal(c, receiptsFor(c.ref));
      setVerdict(r.status === 'intact' ? 'Seal intact. Matches the regulator’s receipt from filing' : 'Seal broken. It does not match what the regulator received');
    } else {
      setVerdict((await verifyChain(chain)).ok ? 'Seal intact. Every link recomputes' : 'Seal broken');
    }
  };

  return (
    <section className="sx-chainsec" id="seal" aria-labelledby="sx-seal-head">
      <div className="sx-chainsec__head">
        <h2 className="sx-h2" id="sx-seal-head">
          Change one word and the chain breaks
        </h2>
        <p className="sx-lead">Every line she speaks is chained to the one before, and RBI keeps the last link as a receipt. Tap any slab to rewrite it</p>
      </div>
      <canvas ref={canvas} className="sx-chainsec__canvas" role="img" aria-label="The sealed record of a complaint as a chain of slabs. Tap one to change its words." />
      <ol className={failed ? 'sx-record' : 'sx-record sx-record--hidden'} aria-label="The sealed record">
        {shown.map((it) => (
          <li key={it.seq}>
            <span lang="hi">{ITEM[it.kind]}</span> <span lang="hi">{it.text}</span> <code>{shortHash(it.hash)}</code>
          </li>
        ))}
      </ol>
      <div className={`sx-verdict${broken >= 0 ? ' sx-verdict--bad' : ''}`}>
        <p className="sx-out" aria-live="polite">
          {broken >= 0
            ? `Seal broken at link ${broken + 1}. RBI’s receipt does not match`
            : verdict || (c?.chain?.length ? `The seal of ${c.ref}, filed in this browser` : 'A sample seal. File a complaint and yours appears here')}
        </p>
        <button className="sx-btn sx-btn--night" type="button" onClick={() => (broken >= 0 ? restore() : void change(0))}>
          {broken >= 0 ? 'Restore her words' : 'Change her words'}
        </button>
        <button className="sx-btn sx-btn--lit" type="button" disabled={broken >= 0} onClick={() => void verify()}>
          Verify the seal
        </button>
      </div>
    </section>
  );
}

const CHECKS = [
  'Identity from this phone (demo)',
  'Active loan with the lender (demo)',
  'Match with the phone’s call log',
  'Evidence grade: day, time or a recording',
  'A clear yes to the whole read-back',
  'RBI’s own match with the lender’s recording',
];
const CHECK_ORDER = ['identity', 'loan', 'call', 'evidence', 'consistency', 'corroboration'];

/** The six checks, as rings coloured by what passed for the latest complaint. */
function Checks({ c }: { c?: Complaint }) {
  const [step, setStep] = useState(0);
  const { canvas, scene } = useScene((m, cv) => m.ringsScene(cv, setStep));
  useEffect(() => {
    const checks = c?.verification?.checks;
    if (scene && checks) scene.set(CHECK_ORDER.map((id) => checks.find((k) => k.id === id)?.status === 'pass'));
  }, [scene, c]);
  return (
    <section className="sx-checks" aria-labelledby="sx-checks-head">
      <div className="sx-two">
        <div>
          <h2 className="sx-h2" id="sx-checks-head">
            Six checks, pulled apart
          </h2>
          <p className="sx-lead">Sweep your cursor up and down the rings. Each is one thing Gawah verifies before anything leaves her phone. Gold means still pending</p>
          <ol className="sx-list">
            {CHECKS.map((t, i) => (
              <li key={t} className={i === step ? 'on' : undefined}>
                {t}
              </li>
            ))}
          </ol>
        </div>
        <div className="sx-box">
          <canvas ref={canvas} role="img" aria-label="Six rings, one for each check" />
        </div>
      </div>
    </section>
  );
}

/** Over the lender: replays whenever a new complaint is filed. */
function Route({ c }: { c?: Complaint }) {
  const { canvas, scene } = useScene((m, cv) => m.routeScene(cv));
  const filed = c?.verification && c.verification.tier !== 3 ? c.ref : '';
  useEffect(() => {
    if (scene && filed) scene.send();
  }, [scene, filed]);
  return (
    <section className="sx-route" aria-labelledby="sx-route-head">
      <div>
        <h2 className="sx-h2" id="sx-route-head">
          Over the lender, never through them
        </h2>
        <p className="sx-lead">They could punish her for complaining, so they are told nothing. Drag to look around</p>
        <div className="sx-box sx-box--wide">
          <canvas ref={canvas} role="img" aria-label="Her phone, a wall standing for the lender, and the RBI Ombudsman. The complaint flies over the wall." />
          <button type="button" className="sx-btn sx-btn--lit" onClick={() => scene?.send()}>
            Show the route
          </button>
        </div>
      </div>
    </section>
  );
}

const CARDS = [
  { id: 1, ask: 'फ़ोन कब आया?', sample: 'रात 10 बजे, नियम टूटा', en: 'Calls only 9 am to 6 pm' },
  { id: 2, ask: 'क्या धमकी दी?', sample: 'बेइज़्ज़ती की धमकी', en: 'No threats or abuse' },
  { id: 3, ask: 'घर में किसी से बात?', sample: 'भाई को फ़ोन किया', en: 'No contacting family' },
  { id: 4, ask: 'बार-बार फ़ोन?', sample: 'इस बार नहीं', en: 'No repeated calls' },
];
const RESULT = { fail: 'नियम टूटा', pass: 'नियम ठीक', unsure: 'पता नहीं' };

/** The four rules as cards that turn over: the latest complaint's result, or the sample sentence's. */
function Rules({ c }: { c?: Complaint }) {
  const [turned, setTurned] = useState<number[]>([]);
  return (
    <section className="sx-rulesec" aria-labelledby="sx-rules-head">
      <div>
        <h2 className="sx-h2" id="sx-rules-head">
          She just talks
        </h2>
        <p className="sx-say" lang="hi">
          <mark>कल रात 10 बजे</mark> <mark>सवेरा फाइनेंस</mark> के एजेंट ने कहा, <mark>घर आकर सबके सामने बेइज़्ज़ती करेंगे</mark>। <mark>मेरे भाई को भी फ़ोन किया</mark>।
        </p>
        <p className="sx-lead">Four RBI rules decide. An optional AI only helps hear unclear speech, and she confirms every word</p>
        <div className="sx-cards">
          {CARDS.map((k) => {
            const rule = c?.rules.find((r) => r.id === k.id);
            const on = turned.includes(k.id);
            const broken = rule ? rule.status === 'fail' : k.id !== 4;
            const unsure = rule?.status === 'unsure';
            return (
              <button
                key={k.id}
                type="button"
                className={`sx-card${on ? ' on' : ''}${broken ? ' broken' : ''}${unsure ? ' unsure' : ''}`}
                aria-pressed={on}
                onClick={() => setTurned((t) => (on ? t.filter((x) => x !== k.id) : [...t, k.id]))}
              >
                <span aria-hidden={on} lang="hi">
                  {k.ask}
                  <small lang="en">Tap to check</small>
                </span>
                <span aria-hidden={!on} lang="hi">
                  {rule ? RESULT[rule.status] : k.sample}
                  <small lang="en">{k.en}</small>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default function Showcase() {
  const [tab, setTab] = useState<Tab>(() => (location.hash === '#desk' ? 'desk' : 'phone'));
  const snap = useSyncExternalStore(runner.subscribe, runner.getSnapshot);
  const latest = useLatest();
  const studio = useRef<HTMLElement>(null);
  const step = stepOf(snap.flow, snap.state, snap.screen);

  const open = (next: Tab) => {
    setTab(next);
    // Land on the surface itself so the whole phone is on screen.
    requestAnimationFrame(() => studio.current?.querySelector('[role=tabpanel]:not([hidden])')?.scrollIntoView({ block: 'start' }));
  };

  return (
    <div className="sx">
      <header className="sx-bar">
        <div>
          <a className="sx-mark" href="#top" aria-label="Gawah, home">
            <span lang="hi">गवाह</span>
            <small>Gawah</small>
          </a>
          <nav aria-label="Main">
            <button type="button" onClick={() => open('phone')}>
              Her phone
            </button>
            <button type="button" onClick={() => open('desk')}>
              The regulator’s desk
            </button>
            <a href="#seal">The seal</a>
            <a className="sx-btn sx-btn--night" href="tel:14448">
              RBI helpline 14448
            </a>
          </nav>
        </div>
      </header>

      <Intro open={open} />

      <section className="sx-studio" ref={studio} aria-labelledby="sx-studio-head">
        <div>
          <div className="sx-studio__top">
            <h2 className="sx-h2" id="sx-studio-head">
              Her phone, then their desk
            </h2>
            <div className="sx-tabs" role="tablist" aria-label="Two sides of one complaint" data-on={tab}>
              <span aria-hidden="true" />
              {(['phone', 'desk'] as Tab[]).map((t) => (
                <button key={t} role="tab" type="button" data-testid={`tab-${t}`} aria-selected={tab === t} onClick={() => setTab(t)}>
                  {t === 'phone' ? 'Borrower’s app' : 'Regulator’s desk'}
                </button>
              ))}
            </div>
          </div>

          {/* Kept mounted so a conversation survives a look at the desk. */}
          <div className="sx-phoneview" role="tabpanel" hidden={tab !== 'phone'}>
            <ol className="sx-steps" aria-label="Where her complaint is">
              {STEPS.map(([title, detail], i) => (
                <li key={title} aria-current={i === step ? 'step' : undefined}>
                  <b>{title}</b>
                  <span>{detail}</span>
                </li>
              ))}
            </ol>
            <div className="sx-stage">
              <App />
              <Found c={latest} />
            </div>
          </div>
          {tab === 'desk' && (
            <div className="sx-desk" role="tabpanel">
              <Regulator />
            </div>
          )}
        </div>
      </section>

      <Rules c={latest} />
      <Chain c={latest} />
      <Checks c={latest} />
      <Route c={latest} />

      <footer className="sx-foot">
        <div>
          <p className="sx-foot__line" lang="hi">
            बोलकर शिकायत करें।
            <br />
            हम आपके गवाह हैं।
          </p>
          <div className="sx-foot__links">
            <a href="?view=app">Open only the phone app</a>
            <a href="?view=regulator">Open only the regulator’s desk</a>
            <a href="tel:14448">Being harassed? RBI helpline 14448</a>
          </div>
          <p className="sx-foot__note">A demo: nothing is really sent. Today, RBI asks borrowers to go to the lender first.</p>
        </div>
      </footer>
    </div>
  );
}
