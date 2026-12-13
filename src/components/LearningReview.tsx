// The reviewer's side of the learning loop, on the regulator screen: pick the words that made a missed
// sentence a threat, and approve them as a rule after the safety check.
import { useState } from 'react';
import { loadLearned, removeLearned } from '../learned';
import { approve, toReview, SAFE_SENTENCES } from '../review';
import type { Case } from '../cases';

function Item({ c, done }: { c: Case; done: (msg: string) => void }) {
  const words = c.said.split(/\s+/).filter(Boolean);
  const [picked, setPicked] = useState<number[]>([]);
  const [error, setError] = useState('');
  const phrase = [...picked].sort((a, b) => a - b).map((i) => words[i].replace(/[,।.!?"]+/g, '')).join(' ');
  return (
    <li className="learn-item">
      <div className="learn-words">
        {words.map((w, i) => (
          <button
            key={i}
            type="button"
            className="learn-word"
            aria-pressed={picked.includes(i)}
            onClick={() => {
              setError('');
              setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));
            }}
          >
            {w}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="reg-seal"
        data-testid="learn-approve"
        disabled={!picked.length}
        onClick={() => {
          const r = approve(phrase, c.said);
          if (r.ok) done(`Learned "${phrase}". Passed ${SAFE_SENTENCES.length} safety checks. The rules catch it from now on.`);
          else setError(r.reason);
        }}
      >
        Approve as threat phrase
      </button>
      {error && <p className="learn-error" data-testid="learn-error">{error}</p>}
    </li>
  );
}

export default function LearningReview() {
  const [message, setMessage] = useState('');
  const [, setTick] = useState(0);
  const waiting = toReview();
  const learned = loadLearned();
  return (
    <section data-testid="learn">
      <h2>Engine review</h2>
      <p className="reg-muted">
        Sentences the rules missed and the borrower confirmed as a threat. Tap the words that make it a threat, then approve.
      </p>
      {message && <p data-testid="learn-message">{message}</p>}
      {waiting.length === 0 && <p className="reg-muted">Nothing waiting.</p>}
      <ul className="learn-list">
        {waiting.map((c) => (
          <Item key={c.said} c={c} done={(m) => (setMessage(m), setTick((t) => t + 1))} />
        ))}
      </ul>
      {learned.length > 0 && (
        <>
          <p>
            <b>Learned phrases</b>
          </p>
          <ul className="learn-list" data-testid="learn-learned">
            {learned.map((p) => (
              <li key={p} className="learn-learned">
                <span>{p}</span>
                <button type="button" className="reg-seal" onClick={() => (removeLearned(p), setMessage(''), setTick((t) => t + 1))}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
