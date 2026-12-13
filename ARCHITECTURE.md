# Gawah architecture: the engine as built

How a spoken complaint becomes a verified, sealed complaint at the regulator. This describes the code in this repository as it is today (13 December 2026). Everything runs in the browser; there is no backend.

**In one line:** speech in → rules engine (understanding, RBI rules, verification, sealing) → regulator. An LLM is optional and is used only as a fallback to *understand* messy speech. It never decides anything.

## 1. The pipeline, stage by stage

"Code" means deterministic TypeScript in this repo. "Browser" means a built-in browser API. "LLM (optional)" means a call made only if a key is configured, and only when the rules could not settle something.

| # | Stage | Files | Type |
|---|---|---|---|
| 1 | Listen: speech to text, Hindi (`hi-IN`), up to 3 alternatives per utterance | `src/speech/listen.ts`, `src/speech/input.ts` | Browser (Chrome Web Speech API) |
| 2 | Speak: Gawah's voice, Hindi voice preferred | `src/speech/speak.ts` | Browser (`speechSynthesis`) |
| 3 | Conversation engine: one state machine at a time; retries, silence, interruptions, on-screen fallbacks | `src/flow/runner.ts`, `src/flow/types.ts` | Code |
| 4 | Stop check: "मुझे शिकायत नहीं दर्ज करवानी" ends the complaint at any point, nothing saved | `src/parse/slots.ts` (`wantsToStop`), `src/flow/complaint.ts` (`withStop`) | Code |
| 5 | Update detection: is this about a complaint she already filed? (fuzzy company names, "अब कोई दिक्कत नहीं", "वापस लेनी है") | `src/flow/complaint.ts` (`updateTarget`), `src/store.ts` (`findComplaint`, `sameName`), `src/amend.ts` | Code |
| 6 | Question on the home screen ("मेरी शिकायत का क्या हुआ?") answered from saved data | `src/store.ts` (`answerQuestion`) | Code |
| 7 | **Fallback A: what does she want?** Only when she has complaints and the rules cannot place her words | `src/llm.ts` (`classifyIntentLLM`), `src/flow/complaint.ts` (`intentUnclear`) | LLM (optional) |
| 8 | Router: which kind of complaint (loan recovery = live module; ration shop = reserve; anything else = general route) | `src/modules/router.ts`, `src/modules/registry.ts` | Code |
| 9 | Understanding her story: dates (including "10 दिन पहले", "पिछले सोमवार"), times, company, the agent's words, family contact, call count | `src/parse/slots.ts`, `src/parse/datetime.ts`, `src/parse/numbers.ts` | Code |
| 10 | **Fallback B: gaps after her story.** One read of the whole story for fields the rules missed | `src/llm.ts` (`extractSlotsLLM`), `src/flow/complaint.ts` (`fillGaps`) | LLM (optional) |
| 11 | Follow-up questions, only for what is still missing (agent's words → time → company → family) | `src/flow/complaint.ts` (`nextStep`) | Code |
| 12 | **Fallback C: a field answer** the rules could not read on the first try, with her story as context | `src/llm.ts` (`extractSlotsLLM`), `src/flow/complaint.ts` (`nonAnswer`) | LLM (optional) |
| 13 | Yes/no understanding (हाँ, जी, ठीक है, नहीं, …) | `src/parse/yesno.ts` | Code |
| 14 | RBI rules: (1) calls only 9 am–6 pm for microfinance, 8 am–7 pm for other loans; (2) no threats or abuse; (3) no contacting family or neighbours; (4) no repeated calls | `src/rules.ts` | Code |
| 15 | Read-back in her own words, then "भेज दूँ?" | `src/complaint.ts` (`readBackText`) | Code |
| 16 | Corrections: "नहीं, समय गलत है" edits that field | `src/flow/complaint.ts` (`editWhich`) | Code |
| 17 | **Fallback D: a correction the rules cannot place** ("नहीं, वो उजाला वाले थे") | `src/llm.ts` (`correctDraftLLM`), `src/flow/complaint.ts` (`applyCorrection`) | LLM (optional) |
| 18 | Consent to the identity and credit-bureau check (asked until she says yes; a no is confirmed once) | `src/flow/complaint.ts` (`consentStates`) | Code |
| 19 | Verification: 6 checks, evidence grade A/B/C, tier 1/2/3, route | `src/verify.ts` | Code (identity and bureau checks simulated, marked "डेमो") |
| 20 | Evidence seal: every statement, answer and confirmation in a SHA-256 hash chain | `src/evidence.ts` | Code (WebCrypto) |
| 21 | Letter to the RBI Ombudsman (copy to the SRO), Hindi and English, lender not told | `src/complaint.ts` (`buildComplaint`) | Code |
| 22 | Save | `src/store.ts` (localStorage key `gawah:v1`) | Code |
| 23 | Regulator receipt: the regulator's own copy of the seal and the whole complaint at filing | `src/receipts.ts` (localStorage key `gawah:regulator-receipts`) | Code |
| 24 | Regulator view: KPIs, pattern and pressure alerts, cases, "Verify seal" against the receipt | `src/regulator.ts`, `src/components/Regulator.tsx` | Code |

Other flows that reuse the same stages:

| Flow | Files | Type |
|---|---|---|
| Live witness: records a real call on speaker (continuous recognition plus audio, hashed), asks her which lines the agent said, files a grade-A complaint | `src/flow/witness.ts`, `src/speech/witness.ts`, `src/audioStore.ts` (IndexedDB) | Browser + Code |
| Demo calls A/B/C (simulated agent voice) and payment promises | `src/flow/call.ts` | Code |
| Ask (पूछिए): answers from saved data; finds a complaint by company, order or date | `src/flow/ask.ts`, `src/store.ts` | Code |
| Changes after filing: appended and sealed, never edited; softening or withdrawal raises a pressure alert | `src/amend.ts`, `src/flow/ask.ts` | Code |

## 1b. The threat pipeline and the learning loop

Rule 2 (no threats or abuse) is judged just before the read-back (`src/flow/complaint.ts`, `judgeThreat`).

```
her words
  -> scanThreat (src/parse/slots.ts)
       strong phrase, or weak word + "or else"  ->  threat (code decides, no AI call)
       weak word only, or no listed word        ->  LLM opinion, if a key is set
            LLM says no                         ->  no threat
            LLM says yes / unsure               ->  ask HER: "क्या एजेंट ने आपको धमकी दी थी?"
            no LLM: weak word                   ->  ask HER
            no LLM: no listed word              ->  no threat
  -> only a strong phrase or her "हाँ" records a threat; the LLM alone never does
```

A quote from the LLM is used only if her words back it. Recorded calls and live witness mode keep the simpler rule (any listed phrase in the agent's own speech counts).

**Learning loop.** Each doubtful threat sentence, and each answer, correction or topic the rules could not read, is logged in this browser (`src/cases.ts`): the judged words with the lender's name and numbers removed (other names may remain), what the rules and the LLM said, and her answer as the label. Nothing is sent or changed automatically. A person downloads the log from Settings, adds reviewed sentences to `src/threat.test.ts` and phrases to the lists, and ships only if every test passes.

**Engine review** (`src/components/LearningReview.tsx`, `src/review.ts`, `src/learned.ts`). On the regulator screen a person picks the words in a sentence she confirmed as a threat. The phrase is accepted only if it has two or more words and flags none of the innocent sentences in `SAFE_SENTENCES`; it then counts as a strong phrase in this browser. It can be removed. Recorded calls do not use learned phrases.

**What this is not.** There is no model of our own, no training and no attention mechanism in this code. Understanding is phrase matching, a 3-word negation window, edit distance and a state machine. Attention exists only inside the bought models (speech-to-text and the LLM).

## 2. Which model

**No model of our own is built in.** The LLM client in `src/llm.ts` talks to any OpenAI-compatible `chat/completions` endpoint entered in Settings (URL, model, key). If only a Sarvam key is saved, Sarvam's `sarvam-105b-conversations` is used. With no key, the LLM stages are skipped and the app is purely rule-based.

The LLM paths are tested with a stand-in model that returns fixed JSON; how well a real model judges these sentences has not been measured.

## 3. What is sent to the LLM, and what comes back

One request per fallback: a single user message, `max_tokens` 300 (80 for intent), sent as `POST <url>` with `authorization: Bearer <key>`. The texts below are the exact prompts the code produces, captured from the running code with the example inputs shown; the replies are examples of a valid answer.

### Fallback A: intent (stage 7)

Sent:

```
A borrower in India is talking to Gawah, a voice app for complaints about loan recovery agents. Speech recognition may misspell names.
Her complaints already filed:
- GW-20261212-001: company "शौनक फाइनेंस", filed 2026-12-12

Decide what she wants and output ONLY JSON: {"intent": "new" | "update" | "withdraw" | "question" | "other", "ref": "<ref from the list, if about one>"}
- new: a new incident to complain about
- update: adds to or changes a filed complaint (including "no problem now", "they were polite")
- withdraw: wants a filed complaint dropped or taken back
- question: asks about her complaints or promises

Her words: """शौनक वाली कंप्लेंट का अब कोई मतलब नहीं है"""
```

Example reply: `{"intent":"withdraw","ref":"GW-20261212-001"}`

What the app does with it: Gawah asks her, "यह आपकी पहले वाली शिकायत के बारे में लगता है। शौनक फाइनेंस वाली शिकायत वापस लेने की बात दर्ज कर दूँ?" Only her "हाँ" records the withdrawal.

### Fallback B and C: missing fields (stages 10 and 12)

Sent:

```
Today is 2026-12-12. A microfinance borrower in India described, in Hindi, a call from a loan recovery agent.
Extract these fields as a single JSON object and output ONLY the JSON (omit a field you cannot find):
{"lender": string (company name as she said it, in Devanagari),
 "date": "YYYY-MM-DD" (कल = yesterday, परसों = 2 days ago),
 "hour": 0-23 (24h; only if she said सुबह/दोपहर/शाम/रात or am/pm, else give 1-12 and set ampmKnown false),
 "minute": 0-59, "ampmKnown": boolean,
 "agentSaid": string (what the agent said, her words),
 "familyContacted": boolean (agent contacted or threatened to tell family / neighbours),
 "familyEvidence": string, "callCount": number}

Her words: """कल रात 10 बजे सवेरा फाइनेंस वाले का फ़ोन आया, फोटो वायरल करने की बात कर रहा था"""
```

Example reply: `{"agentSaid":"फोटो वायरल करने की बात कर रहा था"}`

For stage 12, "Her words" holds her story so far plus her latest answer, and only the field being asked about is used.

### Fallback D: correction at the read-back (stage 17)

Sent:

```
Today is 2026-12-12. A borrower in India told Gawah about a call from a loan recovery agent. Gawah read back a draft and she corrected it.
Her story: """कल रात 10 बजे एजेंट ने फ़ोन करके कहा कि घर आकर सबके सामने बेइज़्ज़ती करेंगे"""
Draft: lender="सवेरा फाइनेंस", date="2026-12-11", hour=22, agentSaid="घर आकर सबके सामने बेइज़्ज़ती करेंगे", familyContacted=true
Her correction: """नहीं, वो उजाला वाले थे, सवेरा वाले नहीं"""

Output ONLY JSON with just the fields her correction changes or adds (same field names as below; omit the rest):
{"lender": string, "date": "YYYY-MM-DD", "hour": 0-23, "minute": 0-59, "ampmKnown": boolean, "agentSaid": string (her words), "familyContacted": boolean, "familyEvidence": string}
```

Example reply: `{"lender":"उजाला फाइनेंस"}`

What the app does with it: the rules re-check the RBI rules on the corrected draft and Gawah reads the whole complaint back again for her "हाँ".

## 4. How LLM output is checked

Every reply goes through the same checks before anything is used (`src/llm.ts`, `guardSlots` in `src/flow/complaint.ts`):

1. **Shape.** Only the first `{…}` block is parsed. Unknown fields are ignored; wrong types are dropped (hour must be an integer 0–23, minute 0–59, date `YYYY-MM-DD`, strings trimmed to 300 characters).
2. **Backed by her words.** A company name must have been said by her (allowing one-letter speech-recognition slips, for words of four or more letters). The agent's words must be at least 60% her own words. Family contact needs her words about it.
3. **Plausible time.** A date in the future or more than about a year back is dropped. An hour is dropped unless she said a number.
4. **Only her complaints.** An intent that points at a complaint number must point at one of hers; any other number is ignored.
5. **Never fills over the rules.** Gap filling only fills fields the rules left empty; it never overwrites them.
6. **Fail-safe direction.** For changes after filing, the LLM can make a change count as more serious (softening or withdrawal), never less, so it cannot hide a pressure alert.
7. **She confirms.** Everything the LLM helped with is read back to her; only her "हाँ" makes it part of the complaint.
8. **Recorded.** The sealed evidence gets a note "AI सहायता से समझा: <fields>", and the regulator view shows "AI-assisted reading, confirmed by her".
9. **Bounded.** 4-second timeout. Any network error, non-200 response, bad JSON or timeout returns nothing and the rules stand. Calls are never retried.

## 5. What never goes to the LLM

- Decisions: whether an RBI rule is broken, the evidence grade, the tier, consent, filing, routing to the regulator, the seal, receipts, tamper checks, pressure alerts.
- Her phone number, identity, consent answer, or credit-bureau result.
- Audio. Only text transcripts are ever sent.
- Live-call transcripts (witness mode) and demo calls.
- Questions in पूछिए, the regulator view, and anything about other borrowers.
- Anything at all when no key is set, or when the rules already understood her.

What is sent: her words in the current conversation; for intent, a list of her own complaints (number, company, filing date); for corrections, the current draft.

## 6. Config switches

| Switch | Where | Default | Effect |
|---|---|---|---|
| LLM endpoint URL, model, key | Settings screen; localStorage `gawah:llmUrl`, `gawah:llmModel`, `gawah:llmKey` | empty | All three set (URL must be `https://`) turns the LLM fallbacks on |
| LLM timeout | `LLM_TIMEOUT_MS` in `src/llm.ts` | 4000 ms | After this the rules stand |
| Rule tries before field help | `LLM_AFTER_TRIES` in `src/flow/complaint.ts` | 1 | Failed tries on a field before stage 12 |
| Field skip | `SKIP_TRIES` / `SKIP_AFTER` in `src/flow/complaint.ts` | 2 (agent's words: 5) | Non-answers before a field is skipped |
| Spoken "unclear" limit | `UNCLEAR_SPOKEN_MAX` in `src/flow/runner.ts` | 2 | Then one prompt to use the screen, then silence |
| On-screen yes/no and typing box | `YESNO_BUTTONS_AFTER`, `TEXT_INPUT_AFTER` in `src/flow/runner.ts` | 3 | Failed tries before the buttons or typing box appear |
| Silence timeout | `DEFAULT_SILENCE_MS` in `src/speech/listen.ts` | 8000 ms | Nothing heard |
| Long answers | `LONG_PAUSE_MS`, `MAX_LONG_MS` in `src/speech/listen.ts` | 3000 ms, 60000 ms | A story ends after a 3-second pause |
| Recognition alternatives | `maxAlternatives` in `src/speech/listen.ts` | 3 | Every alternative is tried by the parsers |
| Live call cap | `MAX_MS` in `src/speech/witness.ts` | 10 minutes | Recording stops by itself |
| Calling hours | `CALL_HOURS` in `src/rules.ts` | microfinance 9–18, other loans 8–19 | Rule 1 |
| Pressure note window | `SOON_DAYS` in `src/amend.ts` | 7 days | A change within this window gets a note on the regulator view |
| Debug mode | URL `?debug=1` | off | Typed input instead of the mic (used by the browser tests) |
| Regulator view | URL `?view=regulator` | off | The regulator's dashboard |
| Reset | Settings → सब मिटाएँ | — | Clears complaints, consent and receipts in this browser |

## 7. Tokens, latency and cost

**Nothing has been measured yet**, because no LLM key has been configured; all testing so far is rule-based. The rule-based engine adds no network latency: every stage except speech recognition runs locally.

Estimates, to be replaced with measurements:

- Prompt size: 680–770 characters per call for the examples above (English instructions plus Devanagari). Depending on the model's tokenizer that is roughly 250–450 input tokens per call. Replies are short JSON, roughly 10–40 output tokens.
- Calls per complaint: zero when the rules understand her, which was every complaint in testing. At most one call per fallback stage that fires; a typical messy complaint would need one or two.
- Latency budget: capped at 4 seconds per call by design.
- Cost: input tokens × the model's input price plus output tokens × its output price, for the model entered in Settings.

How to measure: enter a key in Settings, run the test scripts, and read the request and response sizes and timings in the browser's network panel.

## 8. Where data lives

| Data | Where | Leaves the device? |
|---|---|---|
| Complaints, calls, promises, consent | localStorage `gawah:v1` | No (prototype) |
| Regulator receipts | localStorage `gawah:regulator-receipts` | No (prototype; in production this is the regulator's server) |
| Recorded call audio | IndexedDB `gawah-audio` | No |
| Speech recognition | Chrome's speech service | Audio goes to the browser's recognition service |
| LLM fallback text (only if a key is set) | The endpoint entered in Settings | Yes: the text described in section 5 |
