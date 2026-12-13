// Screen bodies: letter, complaints list, recorded calls, settings, debug box, start overlay.
import { loadCases } from '../cases';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { Drawer } from '@lucasmarkes/hairline/react';
import type { Complaint } from '../types';
import type { CallView } from '../flow/types';
import { CALLS, DEMO_LENDER, SCENARIOS, type Scenario } from '../flow/call';
import { HI_MONTHS } from '../parse/datetime';
import { loadStore } from '../store';
import { statusLabel } from '../amend';
import { receiptCode } from '../receipts';
import { brokenRules } from '../rules';
import { getLlmConfig, getLlmField, setLlmConfig } from '../llm';
import { LANGS, chosenLang, setLang, type Lang } from '../language';
import { getSarvamKey, maskedKey, sarvamError, setSarvamKey, synthesize, translate } from '../sarvam';
import { pushDebugLowConfidence, pushDebugSilence, pushDebugText } from '../speech';
import { RuleList } from './Parts';
import { CheckIcon, DocIcon, GawahMark, MicIcon, MoonIcon, PhoneIcon, PlayIcon, SunIcon, UnsureIcon, CrossIcon } from './Icons';
import { TIER_HI } from '../verify';

/** "Expand the same element": the tapped card grows into the letter where the browser can do it. */
function expandInto(el: HTMLElement, open: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
  if (!doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return open();
  el.style.viewTransitionName = 'complaint';
  const t = doc.startViewTransition(() => {
    el.style.viewTransitionName = '';
    flushSync(open);
  });
  void t.finished.catch(() => {});
}

const CHECK_HI = { pass: 'पूरी', pending: 'बाकी', fail: 'नहीं हुई' } as const;

const dateHi = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${HI_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

// ---------- home ----------

export function HomeHero() {
  return (
    <div className="hero">
      <div className="hero__mark">
        <GawahMark size={88} />
      </div>
      <h2 className="hero__title">गवाह</h2>
      <p className="hero__sub">बोलकर शिकायत करें। हम आपके गवाह हैं।</p>
    </div>
  );
}

// ---------- letter ----------

export function LetterView({ c, onBack, onAmend }: { c: Complaint; onBack: () => void; onAmend?: () => void }) {
  const broken = brokenRules(c.rules).length;
  const v = c.verification;
  const sent = Boolean(v && v.tier !== 3);
  const receipt = receiptCode(c.ref);
  return (
    <article className="letter" data-testid="letter">
      <header className={`letter__head${sent ? ' letter__head--sent' : ''}`}>
        <span className="letter__badge">{broken ? <CheckIcon size={34} /> : <DocIcon size={34} />}</span>
        <div>
          <p className="letter__status" data-testid="complaint-status">
            {statusLabel(c)}
          </p>
          <p className="letter__ref" data-testid="complaint-ref">
            {c.ref}
          </p>
          <p className="letter__meta">
            {c.slots.lender ?? 'कंपनी नहीं बताई'}, {dateHi(c.createdAt)}
          </p>
        </div>
      </header>

      {sent && <p className="letter__blind">लेंडर को आपके बारे में कुछ नहीं बताया गया</p>}

      {receipt && (
        <p className="letter__receipt" data-testid="letter-receipt">
          <span>RBI की रसीद</span>
          <b lang="en">{receipt}</b>
          {c.chain && <span>सबूत की मुहर, {c.chain.length} हिस्से</span>}
        </p>
      )}

      {v && (
        <>
          <h2 className="section-title">{TIER_HI[v.tier]}</h2>
          <ul className="checks" aria-label="गवाह की जाँच">
            {v.checks.map((k) => (
              <li key={k.id} className={`check check--${k.status}`}>
                <span aria-label={CHECK_HI[k.status]}>
                  {k.status === 'pass' ? <CheckIcon size={22} /> : k.status === 'fail' ? <CrossIcon size={22} /> : <UnsureIcon size={22} />}
                </span>
                {k.hi}
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="section-title">RBI के नियम</h2>
      <RuleList rules={c.rules} />

      <details className="letter__full">
        <summary>पूरा शिकायत पत्र, हिंदी और English</summary>
        <pre className="letter__text" lang="hi">
          {c.letterHi}
        </pre>
        <pre className="letter__text" lang="en">
          {c.letterEn}
        </pre>
      </details>

      <p className="letter__help">RBI हेल्पलाइन: 14448</p>
      {onAmend && (
        <button type="button" className="big-btn big-btn--ghost" data-testid="letter-amend" onClick={onAmend}>
          इसमें कुछ जोड़ना या बदलना है
        </button>
      )}
      <button type="button" className="big-btn" data-testid="letter-back" onClick={onBack}>
        वापस
      </button>
    </article>
  );
}

// ---------- complaints list ----------

export function ComplaintList({ onOpen }: { onOpen: (c: Complaint) => void }) {
  const list = [...loadStore().complaints].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!list.length) {
    return (
      <div className="empty">
        <div className="empty__figure">
          <Drawer label="खाली अलमारी" />
        </div>
        <p>अभी कोई शिकायत नहीं है।</p>
        <p className="empty__hint">नई शिकायत के लिए नीचे माइक दबाइए।</p>
      </div>
    );
  }
  return (
    <ul className="cards" aria-label="शिकायतें">
      {list.map((c) => (
        <li key={c.ref}>
          <button type="button" className="card" data-testid="complaint-card" onClick={(e) => expandInto(e.currentTarget, () => onOpen(c))}>
            <span className="card__icon">
              <DocIcon size={34} />
            </span>
            <span className="card__body">
              <span className="card__title">{c.slots.lender ?? 'शिकायत'}</span>
              <span className="card__ref">{c.ref}</span>
              <span className="card__meta">
                {dateHi(c.createdAt)} · <span className={`pill${c.status === 'सहेजी गई' ? ' pill--saved' : ''}`}>{statusLabel(c)}</span>
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

// ---------- recorded calls ----------

const isNight = (sc: Scenario) => CALLS[sc].hour >= 19 || CALLS[sc].hour < 8;

export function CallPicker({ onPlay, onLive }: { onPlay: (sc: Scenario) => void; onLive: () => void }) {
  const recorded = loadStore().calls;
  return (
    <div className="calls">
      <button type="button" className="big-btn big-btn--live" data-testid="call-live" onClick={onLive}>
        <span className="rec-dot" aria-hidden="true" /> लाइव कॉल रिकॉर्ड करें
      </button>
      <p className="screen-hint">
        <PhoneIcon size={26} /> {DEMO_LENDER} की कॉल
      </p>
      <ul className="cards" aria-label="कॉल">
        {SCENARIOS.map((sc) => {
          const done = recorded.filter((r) => r.scenario === sc).length;
          return (
            <li key={sc}>
              <button type="button" className={`card card--call${isNight(sc) ? ' card--night' : ''}`} data-testid={`call-${sc}`} onClick={() => onPlay(sc)}>
                <span className="card__icon">{isNight(sc) ? <MoonIcon size={34} /> : <SunIcon size={34} />}</span>
                <span className="card__body">
                  <span className="card__title">{CALLS[sc].label}</span>
                  <span className="card__meta">
                    कॉल {sc}
                    {done > 0 && (
                      <span className="pill pill--saved">
                        <CheckIcon size={18} /> रिकॉर्ड
                      </span>
                    )}
                  </span>
                </span>
                <span className="card__play">
                  <PlayIcon size={30} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const SPEAKER: Record<string, string> = { gawah: 'गवाह', lender: 'एजेंट', borrower: 'आप', unknown: 'कॉल' };

export function CallScreen({ call, active, onBack, onStop }: { call: CallView; active: boolean; onBack: () => void; onStop: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  const hasRules = Boolean(call.rules);
  // Keep the newest call line (and then the rule results) in view.
  useEffect(() => {
    // Scroll the phone's own content box only, never the page around it.
    const box = end.current?.closest('.content');
    if (box) box.scrollTop = box.scrollHeight;
  }, [call.lines.length, hasRules, call.ended]);
  return (
    <div className={`incall${call.ended ? ' incall--ended' : ''}`} data-testid="incall">
      <div className="incall__top">
        <span className="incall__avatar" aria-hidden="true">
          स
        </span>
        <p className="incall__name">{call.lender}</p>
        <p className="incall__time">{call.timeLabel}</p>
        <p className="incall__rec" data-testid="call-status">
          {call.ended ? (
            'कॉल खत्म'
          ) : (
            <>
              <span className="rec-dot" aria-hidden="true" /> रिकॉर्डिंग
            </>
          )}
        </p>
      </div>
      {call.recording && (
        <button type="button" className="big-btn big-btn--danger" data-testid="witness-stop" onClick={onStop}>
          रोकिए
        </button>
      )}
      <ol className="incall__lines">
        {call.lines.map((l, i) => (
          <li key={i} className={`cline cline--${l.speaker}`} data-testid="call-line" data-speaker={l.speaker}>
            <span className="cline__who">{SPEAKER[l.speaker]}</span>
            <span className="cline__text">{l.text}</span>
          </li>
        ))}
      </ol>
      {call.rules && (
        <div className="incall__summary">
          <h2 className="section-title">RBI के नियम</h2>
          <RuleList rules={call.rules} />
        </div>
      )}
      {call.ended && !active && (
        <button type="button" className="big-btn" data-testid="call-back" onClick={onBack}>
          वापस
        </button>
      )}
      <div ref={end} />
    </div>
  );
}

// ---------- settings ----------

/** One Sarvam key turns on Indian-language listening, speaking and the optional understanding help. */
/** The sentences the rules were unsure about, for a person to review. */
function LearningCases() {
  const cases = loadCases();
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(cases, null, 2)], { type: 'application/json' }));
    a.download = 'gawah-unsure-cases.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <section className="panel">
      <h2 className="section-title">सीखने के मामले</h2>
      <p className="panel__hint">
        जिन बातों पर नियम पक्के नहीं थे: {cases.length}। ये सिर्फ़ इसी फ़ोन में रहती हैं। कोई इंसान इन्हें पढ़कर ही नियम बदलता है।
      </p>
      <button type="button" className="big-btn big-btn--ghost" data-testid="cases-download" disabled={!cases.length} onClick={download}>
        डाउनलोड करें
      </button>
    </section>
  );
}

function SarvamSettings() {
  const [key, setKey] = useState(getSarvamKey);
  const [on, setOn] = useState(() => Boolean(getSarvamKey()));
  const [test, setTest] = useState('');
  const [lang, setLangState] = useState<Lang>(chosenLang);
  const tryVoice = async () => {
    setTest('जाँच रहे हैं…');
    const hello = 'नमस्ते, मैं गवाह हूँ। यह सर्वम की आवाज़ है।';
    const line = lang === 'hi-IN' ? hello : await translate(hello, 'hi-IN', lang);
    if (!line) return setTest(`अनुवाद नहीं हुआ: ${sarvamError() || 'no key saved'}`);
    const audio = await synthesize(line, 'gawah', { lang });
    if (!audio) return setTest(`नहीं चली: ${sarvamError() || 'no key saved'}`);
    try {
      await new Audio(`data:audio/mpeg;base64,${audio}`).play();
      setTest('Sarvam की आवाज़ चल रही है');
    } catch (e) {
      setTest(`आवाज़ नहीं बजी: ${String(e)}`);
    }
  };
  return (
    <section className="panel">
      <h2 className="section-title">Sarvam आवाज़</h2>
      <p className="panel__hint">
        Sarvam की key डालने पर गवाह Sarvam की आवाज़ में बोलता और सुनता है। तब आपकी आवाज़ समझने के लिए Sarvam को भेजी जाती है। key सिर्फ़ इसी फ़ोन में रहती है।
      </p>
      <input
        className="field"
        type="text"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        name="sarvam-subscription"
        style={{ WebkitTextSecurity: 'disc' } as CSSProperties}
        aria-label="Sarvam API key"
        placeholder="Sarvam API key"
        value={key}
        data-testid="settings-sarvam"
        onChange={(e) => setKey(e.target.value)}
      />
      <button
        type="button"
        className="big-btn"
        data-testid="settings-sarvam-save"
        onClick={() => {
          setSarvamKey(key);
          setKey(getSarvamKey());
          setOn(Boolean(getSarvamKey()));
          setTest('');
        }}
      >
        सहेजें
      </button>
      {on && (
        <>
          <label className="panel__hint" htmlFor="settings-lang">
            आपकी भाषा
          </label>
          <select
            id="settings-lang"
            className="field"
            data-testid="settings-lang"
            value={lang}
            onChange={(e) => {
              const v = e.target.value as Lang;
              setLang(v);
              setLangState(v);
              setTest('');
            }}
          >
            {Object.entries(LANGS).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
          <p className="panel__ok">Sarvam चालू है</p>
          <p className="panel__hint" lang="en">
            Saved key: {maskedKey(getSarvamKey())}
          </p>
          <button type="button" className="big-btn big-btn--ghost" data-testid="settings-sarvam-test" onClick={() => void tryVoice()}>
            आवाज़ जाँचें
          </button>
          {test && (
            <p className="panel__hint" data-testid="settings-sarvam-result" role="status">
              {test}
            </p>
          )}
        </>
      )}
    </section>
  );
}

export function SettingsScreen({ onReset }: { onReset: () => void }) {
  const [url, setUrl] = useState(() => getLlmField('url'));
  const [model, setModel] = useState(() => getLlmField('model'));
  const [key, setKey] = useState(() => getLlmField('key'));
  const [saved, setSaved] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  return (
    <div className="settings">
      <SarvamSettings />
      <LearningCases />
      <section className="panel">
        <h2 className="section-title">AI मदद (वैकल्पिक)</h2>
        <p className="panel__hint">
          किसी OpenAI-compatible सेवा का URL, मॉडल और API key डालें। ये सिर्फ़ इसी फ़ोन में रहते हैं। इसके बिना भी ऐप पूरा चलता है।
        </p>
        <input
          className="field"
          type="url"
          autoComplete="off"
          placeholder="https://.../v1/chat/completions"
          value={url}
          data-testid="settings-url"
          onChange={(e) => {
            setUrl(e.target.value);
            setSaved(false);
          }}
        />
        <input
          className="field"
          type="text"
          autoComplete="off"
          placeholder="Model"
          value={model}
          data-testid="settings-model"
          onChange={(e) => {
            setModel(e.target.value);
            setSaved(false);
          }}
        />
        <input
          className="field"
          type="password"
          autoComplete="off"
          placeholder="API key"
          value={key}
          data-testid="settings-key"
          onChange={(e) => {
            setKey(e.target.value);
            setSaved(false);
          }}
        />
        <div className="row">
          <button
            type="button"
            className="big-btn"
            data-testid="settings-save"
            onClick={() => {
              setLlmConfig({ url, model, key });
              setSaved(true);
            }}
          >
            सहेजें
          </button>
          <button
            type="button"
            className="big-btn big-btn--ghost"
            onClick={() => {
              setLlmConfig(null);
              setUrl('');
              setModel('');
              setKey('');
              setSaved(true);
            }}
          >
            हटाएँ
          </button>
        </div>
        {saved && <p className="panel__ok">{getLlmConfig() ? 'सहेज लिया गया।' : getLlmField('key') ? 'URL (https) और मॉडल भी डालें।' : 'हटा दिया गया।'}</p>}
      </section>

      <section className="panel">
        <h2 className="section-title">नियामक का दृश्य</h2>
        <p className="panel__hint">RBI या SRO को पहुँचने वाली शिकायतें, नए टैब में (डेमो)।</p>
        <a className="big-btn big-btn--ghost" href="?view=regulator" target="_blank" rel="noreferrer" data-testid="open-regulator">
          खोलें
        </a>
      </section>

      <section className="panel">
        <h2 className="section-title">रीसेट</h2>
        <p className="panel__hint">सारी शिकायतें, कॉल और वादे मिटा दें (डेमो के लिए)।</p>
        {!confirming ? (
          <button type="button" className="big-btn big-btn--danger" data-testid="reset" onClick={() => setConfirming(true)}>
            सब मिटाएँ
          </button>
        ) : (
          <div className="row">
            <button
              type="button"
              className="big-btn big-btn--danger"
              data-testid="reset-confirm"
              onClick={() => {
                onReset();
                setConfirming(false);
                setResetDone(true);
              }}
            >
              हाँ, मिटाएँ
            </button>
            <button type="button" className="big-btn big-btn--ghost" data-testid="reset-cancel" onClick={() => setConfirming(false)}>
              नहीं
            </button>
          </div>
        )}
        {resetDone && <p className="panel__ok">सब मिटा दिया गया।</p>}
      </section>
    </div>
  );
}

// ---------- debug ----------

export function DebugPanel() {
  const [text, setText] = useState('');
  const send = () => {
    if (!text.trim()) return;
    pushDebugText(text.trim());
    setText('');
  };
  return (
    <form
      className="debug"
      data-testid="debug-panel"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <input
        className="debug__input"
        data-testid="debug-input"
        value={text}
        lang="hi"
        placeholder="यहाँ लिखें (debug)"
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="debug__btn" data-testid="debug-send">
        send
      </button>
      <button type="button" className="debug__btn" data-testid="debug-silence" onClick={() => pushDebugSilence()}>
        silence
      </button>
      <button
        type="button"
        className="debug__btn"
        data-testid="debug-low"
        onClick={() => {
          pushDebugLowConfidence(text.trim() || 'हाँ');
          setText('');
        }}
      >
        low conf
      </button>
    </form>
  );
}

// ---------- start overlay ----------

export function StartOverlay({ onStart }: { onStart: () => void }) {
  return (
    <button type="button" className="start" data-testid="start" onClick={onStart} aria-label="शुरू करें">
      <span className="start__icon">
        <MicIcon size={84} />
      </span>
      <span className="start__label">शुरू करें</span>
      <span className="start__brand">
        <GawahMark size={28} /> गवाह
      </span>
    </button>
  );
}
