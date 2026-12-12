// The regulator's screen (?view=regulator): what the RBI Ombudsman or a microfinance SRO receives from Gawah.
// Reads the same saved data as the borrower's app and refreshes when a complaint is filed in another tab.
import { useEffect, useState } from 'react';
import { loadStore, overwriteComplaintForDemo } from '../store';
import { checkSeal, receiptCode, receiptsFor, type SealCheck } from '../receipts';
import { editLetter, editWord, rewriteAndReseal } from '../tamper';
import type { Complaint } from '../types';
import { regulatorStats, unsentItems, type Case } from '../regulator';
import { RULE_TEXT } from '../rules';
import type { RuleId } from '../types';

const RULE_SHORT: Record<RuleId, string> = { 1: 'Outside 9 am to 6 pm', 2: 'Threats or abuse', 3: 'Family contacted', 4: 'Repeated calls' };
const TIER: Record<number, string> = { 1: 'Tier 1 · fast lane', 2: 'Tier 2 · recording requested', 3: 'Tier 3 · held' };

function useStore() {
  const [data, setData] = useState(loadStore);
  useEffect(() => {
    const refresh = () => setData(loadStore());
    window.addEventListener('storage', refresh);
    const t = setInterval(refresh, 2000);
    return () => {
      window.removeEventListener('storage', refresh);
      clearInterval(t);
    };
  }, []);
  return data;
}

const WHO: Record<string, string> = { borrower: "borrower's", agent: "agent's", gawah: "Gawah's", unknown: 'unattributed' };
const KIND: Record<string, string> = {
  statement: 'statement',
  answer: 'answer',
  readback: 'read-back',
  confirm: 'confirmation',
  line: 'call line',
  audio: 'audio',
  amendment: 'later change',
};

/** Short verdict on the button, and the reason under it. */
function describe(r: SealCheck): { ok: boolean; label: string; detail: string } {
  switch (r.status) {
    case 'intact':
      return { ok: true, label: 'Seal intact', detail: "Matches the regulator's receipt from filing" };
    case 'no-receipt':
      return { ok: true, label: 'Seal intact', detail: 'Hashes check out; filed before receipts, nothing to compare with' };
    case 'tampered':
      return {
        ok: false,
        label: 'Tampered',
        detail: `Changed at item ${r.at}${r.item ? ` (${WHO[r.item.who] ?? ''} ${KIND[r.item.kind] ?? r.item.kind})` : ''}`,
      };
    case 'rewritten':
      return { ok: false, label: 'Tampered', detail: "Rewritten and re-sealed: does not match the regulator's receipt from filing" };
    case 'shortened':
      return { ok: false, label: 'Tampered', detail: `Evidence removed: ${r.items} items, the regulator received ${r.expected}` };
    case 'unreceipted':
      return { ok: false, label: 'Tampered', detail: `${r.extra} item(s) added outside Gawah, never received by the regulator` };
    case 'record-changed':
      return {
        ok: false,
        label: 'Tampered',
        detail: `Edited after filing (${r.fields.join(', ')}): does not match what the regulator received`,
      };
  }
}

function SealButton({ k }: { k: Case }) {
  const [checked, setChecked] = useState<{ sig: string; ok: boolean; label: string; detail: string } | null>(null);
  // A verdict belongs to the content it was computed for; once the complaint changes, it needs a fresh check.
  const sig = k.complaint ? JSON.stringify([k.complaint.chain, k.complaint.slots, k.complaint.letterHi, k.complaint.letterEn]) : '';
  const res = checked?.sig === sig ? checked : null;
  if (!k.complaint?.chain) return <span className="reg-muted">{k.sample ? 'sample' : '-'}</span>;
  const code = receiptCode(k.ref);
  return (
    <div>
      <button
        type="button"
        className={`reg-seal reg-seal--${res === null ? 'idle' : res.ok ? 'ok' : 'bad'}`}
        data-testid="verify-seal"
        onClick={async () => setChecked({ sig, ...describe(await checkSeal(k.complaint!, receiptsFor(k.ref))) })}
      >
        {res?.label ?? 'Verify seal'}
      </button>
      {res && (
        <div className="reg-muted reg-seal-detail" data-testid="seal-detail">
          {res.detail}
        </div>
      )}
      {code && (
        <div className="reg-muted reg-seal-detail" data-testid="receipt-code">
          Receipt {code}
        </div>
      )}
    </div>
  );
}

/** Demo: try what a middleman or insider would do, then press Verify seal. Undo puts the original back. */
function TamperTest({ cases }: { cases: Complaint[] }) {
  const [backup, setBackup] = useState<Record<string, Complaint>>({});
  if (!cases.length) return null;
  const run = async (c: Complaint, f: (c: Complaint) => Complaint | Promise<Complaint>) => {
    if (!backup[c.ref]) setBackup((b) => ({ ...b, [c.ref]: c }));
    overwriteComplaintForDemo(await f(c));
    window.dispatchEvent(new Event('storage')); // refresh this tab now, not in 2 s
  };
  return (
    <section className="reg-tamper" data-testid="reg-tamper">
      <h2>Tamper test (demo)</h2>
      <p className="reg-muted">
        Try what a middleman or an insider could do to a filed complaint, then press Verify seal in the table above.
      </p>
      {cases.map((c) => (
        <div className="reg-tamper__row" key={c.ref}>
          <b>{c.ref}</b>
          <button type="button" data-testid="tamper-word" onClick={() => run(c, editWord)}>
            Change her words
          </button>
          <button type="button" data-testid="tamper-reseal" onClick={() => run(c, rewriteAndReseal)}>
            Change her words and recalculate the seal
          </button>
          <button type="button" data-testid="tamper-letter" onClick={() => run(c, editLetter)}>
            Change only the letter
          </button>
          {backup[c.ref] && (
            <button
              type="button"
              data-testid="tamper-undo"
              onClick={() => {
                overwriteComplaintForDemo(backup[c.ref]);
                window.dispatchEvent(new Event('storage'));
                setBackup((b) => {
                  const rest = { ...b };
                  delete rest[c.ref];
                  return rest;
                });
              }}
            >
              Undo
            </button>
          )}
        </div>
      ))}
    </section>
  );
}

export default function Regulator() {
  const data = useStore();
  const [sample, setSample] = useState(true);
  const s = regulatorStats(data.complaints, data.records ?? [], sample);
  const unsent = unsentItems(data.complaints, data.records ?? []);
  const own = s.cases.filter((k) => !k.sample).length;
  const sent = s.byTier[1] + s.byTier[2];
  const maxRule = Math.max(1, ...Object.values(s.byRule));
  return (
    <main className="reg" data-testid="regulator">
      <header className="reg-head">
        <div>
          <h1>Verified recovery-harassment complaints</h1>
          <p>
            Filed by borrowers by voice through Gawah, verified before sending. Lenders are not told who complained.
          </p>
        </div>
        <p className="reg-muted" data-testid="reg-source">
          Showing complaints saved in this browser at <b>{window.location.host}</b>: {own} sent, {unsent.length} not sent. A complaint filed
          at a different address (the live site, localhost:5173 or Docker on :3000) appears only there.
        </p>
        <label className="reg-toggle">
          <input type="checkbox" id="reg-sample" checked={sample} onChange={(e) => setSample(e.target.checked)} /> Include sample
          cases from other borrowers
        </label>
      </header>

      <section className="reg-kpis">
        <div><b>{sent}</b>sent to the regulator</div>
        <div><b>{s.byTier[1]}</b>fast lane (tier 1)</div>
        <div><b>{s.byTier[3]}</b>held, verification incomplete</div>
        <div><b>{Math.round(s.nightShare * 100)}%</b>calls outside 9 am to 6 pm</div>
        <div><b>{s.otherModules}</b>other complaint types saved</div>
      </section>

      {s.alerts.length > 0 && (
        <section className="reg-alerts" data-testid="reg-alerts">
          <h2>Alerts</h2>
          <ul>
            {s.alerts.map((a, i) => (
              <li key={i} className={a.kind === 'pressure' ? 'reg-alert--pressure' : undefined} data-testid={a.kind === 'pressure' ? 'reg-pressure' : undefined}>
                {a.kind === 'pressure' ? (
                  <>
                    <b>Possible pressure on borrower · {a.ref} ({a.lender})</b>: {a.text}
                  </>
                ) : (
                  <>
                    <b>{a.lender}</b>: {a.text}
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="reg-grid">
        <section>
          <h2>Rules broken</h2>
          {([1, 2, 3, 4] as RuleId[]).map((r) => (
            <div className="reg-bar" key={r} title={RULE_TEXT[r].en}>
              <span>{RULE_SHORT[r]}</span>
              <i style={{ width: `${(s.byRule[r] / maxRule) * 100}%` }} />
              <b>{s.byRule[r]}</b>
            </div>
          ))}
        </section>
        <section>
          <h2>By lender</h2>
          <div className="reg-scroll">
            <table>
              <thead>
                <tr><th>Lender</th><th>Cases</th><th>Threats</th><th>Family</th><th>Night</th><th>Recorded (A)</th></tr>
              </thead>
              <tbody>
                {s.lenders.map((l) => (
                  <tr key={l.lender}>
                    <td>{l.lender}</td><td>{l.cases}</td><td>{l.threats}</td><td>{l.family}</td><td>{l.night}</td><td>{l.gradeA}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section>
        <h2>Cases</h2>
        <div className="reg-scroll">
          <table data-testid="reg-cases">
            <thead>
              <tr><th>Ref</th><th>Lender</th><th>Status</th><th>Evidence</th><th>Rules</th><th>Source</th><th>Seal</th></tr>
            </thead>
            <tbody>
              {s.cases.map((k) => (
                <tr key={k.ref} className={k.sample ? 'reg-sample' : 'reg-own'} data-testid={k.sample ? undefined : 'reg-own-case'}>
                  <td>{k.ref}</td>
                  <td>{k.lender}</td>
                  <td className="reg-wrap">
                    {k.tier ? TIER[k.tier] : '-'}
                    {k.pressure && (
                      <span className={`reg-flag reg-flag--${k.pressure.level}`} data-testid="reg-flag">
                        {k.pressure.level === 'alert' ? 'Weakened after filing' : 'Changed soon after filing'}
                      </span>
                    )}
                    {k.complaint?.amendments?.length ? (
                      <details className="reg-history">
                        <summary>Original + {k.complaint.amendments.length} later</summary>
                        <p>
                          <b>Original:</b> "{k.complaint.slots?.agentSaid ?? '-'}"
                        </p>
                        {k.complaint.amendments.map((a, i) => (
                          <p key={i}>
                            <b>
                              Day {a.daysAfter}, {a.kind}:
                            </b>{' '}
                            "{a.text}"
                          </p>
                        ))}
                      </details>
                    ) : null}
                  </td>
                  <td>Grade {k.grade}</td>
                  <td>{k.rules.map((r) => RULE_SHORT[r]).join(', ') || '-'}</td>
                  <td>{k.source === 'call' ? 'Recorded call' : 'Spoken'}</td>
                  <td><SealButton k={k} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {unsent.length > 0 && (
          <>
            <h2>Not sent to the regulator</h2>
            <div className="reg-scroll">
              <table data-testid="reg-unsent">
                <thead>
                  <tr><th>Ref</th><th>What</th><th>Why not sent</th></tr>
                </thead>
                <tbody>
                  {unsent.map((u) => (
                    <tr key={u.ref}>
                      <td>{u.ref}</td>
                      <td className="reg-wrap">{u.what}</td>
                      <td className="reg-wrap">{u.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <TamperTest cases={data.complaints.filter((c) => c.verification && c.chain?.length)} />
        <p className="reg-muted">Sample cases use placeholder lender names and are not real. Identity and credit-bureau checks are simulated in this prototype.</p>
      </section>
    </main>
  );
}
