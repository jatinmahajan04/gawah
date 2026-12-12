// Small shared UI pieces: conversation log, caption, mic, yes/no buttons, rule list.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { activeLang, langVersion, shown, subscribeLang } from '../language';
import type { RuleResult } from '../types';
import type { LogLine, Snapshot } from '../flow/types';
import { CheckIcon, CrossIcon, GawahMark, MicIcon, PhoneIcon, SpeakerIcon, UnsureIcon } from './Icons';

const TESTID: Record<LogLine['who'], string> = { gawah: 'gawah-line', user: 'user-line', lender: 'lender-line' };

/** Every spoken line (Gawah, her, the simulated lender), newest at the bottom. */
export function Conversation({ log, hidden, echo }: { log: LogLine[]; hidden?: boolean; echo?: string }) {
  const end = useRef<HTMLDivElement>(null);
  useSyncExternalStore(subscribeLang, langVersion);
  useEffect(() => {
    // Scroll only the phone's own content box: scrollIntoView would drag the whole page along.
    const box = end.current?.closest('.content');
    if (!hidden && box) box.scrollTop = box.scrollHeight;
  }, [log.length, hidden]);
  return (
    <section className={hidden ? 'conversation sr-only' : 'conversation'} aria-label="बातचीत" data-testid="conversation">
      {log.map((l, i) => (
        // The newest line is already shown large in the caption below: keep it for screen readers only.
        <div key={l.id} className={`bubble bubble--${l.who}${i === log.length - 1 && l.text === echo ? ' sr-only' : ''}`} data-testid={TESTID[l.who]}>
          {l.who === 'gawah' && (
            <span className="bubble__who">
              <GawahMark size={20} />
            </span>
          )}
          {l.who === 'lender' && (
            <span className="bubble__who">
              <PhoneIcon size={20} />
            </span>
          )}
          <span className="bubble__text">{shown(l.text, l.who)}</span>
        </div>
      ))}
      <div ref={end} />
    </section>
  );
}

/** The latest spoken line, big, always on screen. */
export function Caption({ snap }: { snap: Snapshot }) {
  useSyncExternalStore(subscribeLang, langVersion);
  const c = snap.caption;
  return (
    <div
      className={`caption${c?.who === 'lender' ? ' caption--lender' : ''}${snap.speaking ? ' caption--speaking' : ''}`}
      data-testid="caption"
      data-speaker={c?.who ?? ''}
      aria-live="polite"
    >
      <span className="caption__icon">{c?.who === 'lender' ? <PhoneIcon size={26} /> : <GawahMark size={26} />}</span>
      <p className="caption__text" lang={activeLang()}>
        {c ? shown(c.text, c.who) : 'गवाह'}
      </p>
    </div>
  );
}

export function MicButton({
  snap,
  onTap,
  label = 'बोलिए',
  big,
}: {
  snap: Snapshot;
  onTap: () => void;
  label?: string;
  big?: boolean;
}) {
  const mode = snap.speaking ? 'speaking' : snap.listening ? 'listening' : 'ready';
  const text = mode === 'listening' ? 'सुन रही हूँ…' : label;
  return (
    <div className={`mic-wrap${big ? ' mic-wrap--big' : ''}`}>
      <button
        type="button"
        className={`mic mic--${mode}`}
        data-testid="mic"
        data-mode={mode}
        aria-label="बोलिए"
        onClick={onTap}
      >
        <span className="mic__ring" aria-hidden="true" />
        <span className="mic__icon" data-on={mode !== 'speaking'}>
          <MicIcon size={big ? 52 : 40} />
        </span>
        <span className="mic__icon" data-on={mode === 'speaking'}>
          <SpeakerIcon size={big ? 52 : 40} className="speaker" />
        </span>
      </button>
      <span className="mic__label" aria-hidden="true">
        {text}
      </span>
    </div>
  );
}

/** After repeated failed tries: type the answer instead (for a family member or helper). Same pipeline as speech. */
export function TextFallback({ onSend }: { onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  return (
    <form
      className="typebox"
      onSubmit={(e) => {
        e.preventDefault();
        const t = text.trim();
        if (!t) return;
        onSend(t);
        setText('');
      }}
    >
      <label htmlFor="fallback-text" className="typebox__label">
        आवाज़ समझ नहीं आ रही। कोई और लिखकर बता सकता है:
      </label>
      <div className="typebox__row">
        <input
          id="fallback-text"
          className="field"
          data-testid="fallback-text"
          value={text}
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="big-btn" data-testid="fallback-send">
          भेजें
        </button>
      </div>
    </form>
  );
}

export function YesNoButtons({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return (
    <div className="yesno" role="group" aria-label="हाँ या नहीं">
      <button type="button" className="yesno__btn yesno__btn--yes" data-testid="btn-yes" onClick={onYes}>
        <CheckIcon size={36} />
        <span>हाँ</span>
      </button>
      <button type="button" className="yesno__btn yesno__btn--no" data-testid="btn-no" onClick={onNo}>
        <CrossIcon size={36} />
        <span>नहीं</span>
      </button>
    </div>
  );
}

const STATUS_HI: Record<RuleResult['status'], string> = { pass: 'ठीक', fail: 'टूटा', unsure: 'पता नहीं' };

/** The four RBI rules with pass / fail / unsure. */
export function RuleList({ rules }: { rules: RuleResult[] }) {
  return (
    <ul className="rules" aria-label="RBI के नियम">
      {rules.map((r) => (
        <li key={r.id} className={`rule rule--${r.status}`} data-testid={`rule-${r.id}`} data-status={r.status}>
          <span className="rule__icon" aria-label={STATUS_HI[r.status]}>
            {r.status === 'pass' ? <CheckIcon size={26} /> : r.status === 'fail' ? <CrossIcon size={26} /> : <UnsureIcon size={26} />}
          </span>
          <span className="rule__body">
            <span className="rule__title">{r.titleHi}</span>
            {r.status === 'fail' && r.evidence && <span className="rule__evidence">“{r.evidence}”</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
