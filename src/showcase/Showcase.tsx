// The one-link showcase: the hour drawn as light, then the real borrower app and the real regulator desk
// as two tabs, the seal of the latest complaint, the route past the lender and the four RBI rules.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Loupe, Sieve } from '@lucasmarkes/hairline/react';
import App from '../App';
import Regulator from '../components/Regulator';
import { runner } from '../runtime';
import { loadStore } from '../store';
import { checkSeal, receiptsFor } from '../receipts';
import { buildChain, shortHash, verifyChain } from '../evidence';
import { brokenRules } from '../rules';
import { formatDateTimeHi } from '../parse/datetime';
import type { Complaint, EvidenceItem } from '../types';
import { initHour } from './hour';
import { initCoin } from './coin';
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
  statement: 'Her words',
  answer: 'Her answer',
  readback: 'The read-back',
  confirm: 'Her yes',
  line: 'A call line',
  audio: 'The recording',
  amendment: 'A later change',
  assist: 'An AI-assist note',
};

const SAMPLE_AT = '2026-12-11T10:00:00.000Z';

/** The hash chain of the latest complaint (or a sample one), checked with the same code the desk uses. */
function Seal({ c }: { c?: Complaint }) {
  const [sample, setSample] = useState<EvidenceItem[]>([]);
  // A verdict belongs to the chain it was computed for.
  const [checked, setChecked] = useState<{ head: string; text: string }>({ head: '', text: '' });
  useEffect(() => {
    void buildChain([
      { at: SAMPLE_AT, who: 'borrower', kind: 'statement', text: 'कल रात 10 बजे एजेंट ने कहा, घर आकर सबके सामने बेइज़्ज़ती करेंगे' },
      { at: SAMPLE_AT, who: 'borrower', kind: 'answer', text: 'मेरे भाई को भी फ़ोन किया' },
      { at: SAMPLE_AT, who: 'gawah', kind: 'readback', text: 'आपकी शिकायत पढ़कर सुनाई' },
      { at: SAMPLE_AT, who: 'borrower', kind: 'confirm', text: 'हाँ' },
    ]).then(setSample);
  }, []);
  const chain = c?.chain?.length ? c.chain : sample;
  const head = chain.at(-1)?.hash ?? '';
  const verdict = checked.head === head ? checked.text : '';
  useEffect(() => {
    if (!head) return;
    (window as unknown as { gawahSeal?: string }).gawahSeal = head;
    dispatchEvent(new CustomEvent('gawah:seal', { detail: head }));
  }, [head]);
  const verify = async () => {
    dispatchEvent(new Event('gawah:verify'));
    if (c?.chain?.length) {
      const r = await checkSeal(c, receiptsFor(c.ref));
      setChecked({ head, text: r.status === 'intact' ? 'Seal intact. Matches the regulator’s receipt from filing' : 'Seal broken. It does not match what the regulator received' });
    } else {
      setChecked({ head, text: (await verifyChain(chain)).ok ? 'Seal intact. Every link recomputes' : 'Seal broken' });
    }
  };
  return (
    <section className="sx-seal" id="seal" aria-labelledby="sx-seal-head">
      <div className="sx-container sx-seal__grid">
        <div>
          <h2 className="sx-h2" id="sx-seal-head">
            Change a word, and RBI knows
          </h2>
          <p className="sx-lead">Each line is hashed into the next, and RBI keeps the last hash as a receipt.</p>
          <ol className="sx-chain">
            {chain.slice(-5).map((it) => (
              <li key={it.seq}>
                <span>{ITEM[it.kind]}</span>
                <code>{shortHash(it.hash)}</code>
              </li>
            ))}
          </ol>
          <button className="sx-btn sx-btn--primary" type="button" onClick={() => void verify()}>
            Verify the seal
          </button>
          <p className="sx-out" aria-live="polite">
            {verdict || (c?.chain?.length ? `The seal of ${c.ref}, filed in this browser` : 'A sample seal, computed in this browser')}
          </p>
        </div>
        <div className="sx-coin">
          <canvas
            id="coin"
            tabIndex={0}
            role="img"
            aria-label="The seal as a machined metal disc with the complaint’s hash engraved around गवाह. Drag or use the arrow keys to turn it."
          />
        </div>
      </div>
    </section>
  );
}

const RULES = [
  ['Calls only 9 am to 6 pm', 'सुबह 9 बजे से पहले या शाम 6 बजे के बाद फ़ोन नहीं'],
  ['No threats or abuse', 'धमकी, गाली या बेइज़्ज़ती नहीं'],
  ['No calls to family or neighbours', 'घरवालों, रिश्तेदारों या पड़ोसियों को फ़ोन या बताना नहीं'],
  ['No repeated calls', 'बार-बार फ़ोन करके परेशान करना नहीं'],
];

/** The path from her phone to the regulator, drawn as threads that pass over the lender. */
function threads() {
  return Array.from({ length: 13 }, (_, i) => {
    const s = i / 12 - 0.5;
    const d = `M 130 ${268 + s * 20} C ${360 + s * 90} ${30 + s * 130}, ${560 - s * 60} ${-10 + s * 40}, 656 ${60 + s * 70} S ${960 + s * 110} ${90 - s * 150}, 1182 ${268 - s * 20}`;
    return <path key={i} d={d} style={{ opacity: 0.75 - Math.abs(s) * 1.1 }} />;
  });
}

export default function Showcase() {
  const [tab, setTab] = useState<Tab>(() => (location.hash === '#desk' ? 'desk' : 'phone'));
  const snap = useSyncExternalStore(runner.subscribe, runner.getSnapshot);
  const latest = useLatest();
  const studio = useRef<HTMLElement>(null);
  const step = stepOf(snap.flow, snap.state, snap.screen);

  useEffect(() => {
    const stopHour = initHour();
    const stopCoin = initCoin();
    return () => {
      stopHour();
      stopCoin();
    };
  }, []);

  const open = (next: Tab) => {
    setTab(next);
    // Land on the surface itself so the whole phone is on screen.
    requestAnimationFrame(() => studio.current?.querySelector('[role=tabpanel]:not([hidden])')?.scrollIntoView({ block: 'start' }));
  };

  return (
    <div className="sx">
      <header className="sx-bar">
        <div className="sx-container">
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

      <section className="sx-hero" id="top" aria-labelledby="sx-hero-head">
        <div className="sx-day" aria-hidden="true" />
        <canvas className="sx-hour" id="hour" role="img" aria-label="One day as a ribbon of light, bright from 9 am to 6 pm, the hours RBI allows recovery calls." />
        <div className="sx-container">
          <div className="sx-hero__text">
            <h1 id="sx-hero-head">
              The 10 pm call
              <br />
              has a witness
            </h1>
            <p className="sx-lead">She speaks Hindi. Gawah checks RBI’s rules and files her complaint.</p>
            <div className="sx-actions">
              <button type="button" className="sx-btn sx-btn--primary" onClick={() => open('phone')}>
                Try her complaint
              </button>
              <button type="button" className="sx-btn sx-btn--night" onClick={() => open('desk')}>
                Open the regulator’s desk
              </button>
            </div>
          </div>
        </div>
        <span className="hour-mark" data-hour="9">
          <i />
          <b>9 am</b>
        </span>
        <span className="hour-mark" data-hour="18">
          <i />
          <b>6 pm</b>
        </span>
        <span className="sx-leadline" id="hour-line" aria-hidden="true" />
        <div className="sx-readout" id="hour-out" aria-live="polite">
          <b id="hour-time">10 pm</b>
          <span id="hour-hi" lang="hi">
            शाम 6 बजे के बाद फ़ोन
          </span>
          <span id="hour-en">Breaks RBI’s call-hours rule</span>
        </div>
        <button className="sx-cap" id="hour-cap" type="button" role="slider" aria-label="Drag to change the hour of the call" aria-valuemin={6} aria-valuemax={24} aria-valuenow={22} aria-valuetext="10 pm">
          <span className="sx-cap__tip">Drag the hour</span>
        </button>
        <button className="sx-hold" id="hour-pause" type="button">
          Hold the light still
        </button>
      </section>

      <section className="sx-studio" ref={studio} aria-labelledby="sx-studio-head">
        <div className="sx-container">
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

      <Seal c={latest} />

      <section className="sx-route" aria-labelledby="sx-route-head">
        <div className="sx-container">
          <h2 className="sx-h2" id="sx-route-head">
            Straight past the lender
          </h2>
          <p className="sx-lead">They could punish her for complaining, so they are never told.</p>
          <figure className="sx-path" aria-label="The sealed complaint goes from her phone to the RBI Ombudsman and passes over the lender, who is told nothing.">
            <svg viewBox="0 0 1312 420" aria-hidden="true">
              {threads()}
            </svg>
            <div className="sx-slab sx-slab--her">
              <b>Her phone</b>
              <span>Sealed here</span>
            </div>
            <div className="sx-slab sx-slab--lender">
              <b lang="hi">सवेरा फाइनेंस</b>
              <span>Told nothing</span>
            </div>
            <div className="sx-slab sx-slab--rbi">
              <b>RBI Ombudsman</b>
              <span>Keeps a receipt</span>
            </div>
          </figure>
        </div>
      </section>

      <section className="sx-rulesec" aria-labelledby="sx-rules-head">
        <div className="sx-container sx-rulesec__grid">
          <div>
            <h2 className="sx-h2" id="sx-rules-head">
              Four RBI rules decide
            </h2>
            <p className="sx-lead">An optional AI only helps hear unclear speech, and she confirms every word.</p>
            <div className="sx-figure sx-figure--sieve">
              <Sieve label="Three sieves stacked, one for each stage of checking" />
            </div>
          </div>
          <ul className="sx-rows">
            {RULES.map(([en, hi]) => (
              <li key={en}>
                <h3>{en}</h3>
                <p lang="hi">{hi}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="sx-foot">
        <div className="sx-container">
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
