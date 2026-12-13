# Gawah (गवाह): a witness for every borrower

Gawah lets a microfinance borrower who cannot read file a complaint against a loan recovery agent just by talking in Hindi.
It asks a few short questions out loud, checks what happened against the RBI rules for recovery agents, and reads the complaint back before filing.
Recorded recovery calls become evidence: Gawah notes what the agent said, what she promised, and which rules were broken.

<p>
  <img src="docs/screenshot.png" alt="Gawah home screen: the greeting and the big बोलिए button" width="560">
  <img src="docs/screenshot-letter.png" alt="A filed complaint letter with the broken RBI rules" width="240">
</p>

- Live: https://jatinmahajan04.github.io/gawah/ (open in Chrome and allow the microphone)
- Demo video: coming soon

Built for the hackathon "India Runs on Voice" (Scaler x Wispr), theme: public infrastructure and civic services.

## Who it is for

Mostly women in villages, on basic Android phones, in noisy homes, speaking Hindi with regional accents and English words like loan, EMI and agent.
She never types and never reads. Every step works by voice, with large tap buttons only as a fallback.

## The one link

The front page runs edge to edge around the real app: an introduction over a 3D voice field that answers the cursor, the borrower's app and the regulator's desk as two tabs, the four rules as cards that turn over, the sealed record of your latest complaint as a 3D chain (verify it, or change a word and watch it break; this is a demonstration on screen and the saved complaint is untouched), the six checks as rings, and the route that goes over the lender to the RBI Ombudsman. `?view=app` shows the app alone (for a borrower's phone) and `?view=regulator` the desk alone.

## Sarvam (optional)

Paste a Sarvam API key in Settings (Sarvam आवाज़) and Gawah listens with Saaras v4 (with her lenders' names as hints), speaks with Bulbul, and uses a Sarvam model for the understanding fallback. The browser's own speech stays as the fallback on any error or timeout. The key is kept in this browser only and is never committed. With it on, her audio is sent to Sarvam to be transcribed. Settings also offers Marathi and Kannada: her words are translated to Hindi for the rules and Gawah's lines are translated back and spoken, with her own words sealed in the evidence. Buttons and live call recording stay Hindi.

## How to run

With Docker (one command):

```sh
docker compose up --build
```

Then open http://localhost:3000 in Chrome and allow the microphone. No keys and no `.env` file are needed.

Without Docker (Node 22 or newer):

```sh
npm install
npm run dev
```

Open the printed localhost URL in Chrome and allow the microphone. No API key is needed.

- Debug mode: add `?debug=1` to the URL to type instead of speaking (also has buttons to simulate silence and low-confidence speech).
- Unit tests: `npm test`
- End-to-end tests: `npx playwright install chromium && npm run test:e2e`
- Production build: `npm run build`

## How the voice flow works

### Complaint (home screen)

1. Gawah: "नमस्ते, मैं गवाह हूँ। बताइए, क्या हुआ?" She tells the whole story in one go, for example "कल रात 10 बजे एजेंट ने फ़ोन करके धमकी दी, और मेरे भाई को भी फ़ोन किया।"
2. Gawah picks out the lender, day and time, what the agent said, and whether family or neighbours were contacted. It only asks for what is missing:
   - "किस कंपनी से लोन लिया है?"
   - "कॉल किस दिन और कितने बजे आई थी?"
   - "एजेंट ने क्या कहा?"
   - "क्या उन्होंने घर में या पड़ोस में किसी और से बात की?"
3. Lender check: "सवेरा फाइनेंस, सही?" On "नहीं": "कंपनी का नाम फिर से बताइए।"
4. Read-back: "आपकी शिकायत: 28 नवंबर रात 10 बजे, सवेरा फाइनेंस के एजेंट ने धमकी दी और आपके भाई को फ़ोन किया। यह RBI के तीन नियमों के ख़िलाफ़ है। भेज दूँ?"
   On "नहीं": "क्या बदलना है?" and she corrects that one part.
5. The first time, Gawah asks once for consent to check her phone number and loan: "शिकायत पक्की करने के लिए, क्या मैं आपका फ़ोन नंबर और लोन की जानकारी जाँच लूँ? लेंडर को कुछ नहीं बताया जाएगा।"
6. On "हाँ" Gawah verifies the complaint itself and files it straight with the regulator. The letter appears with a reference like `GW-20261129-001`, and Gawah says:
   "शिकायत सीधे RBI लोकपाल को भेज दी गई, तेज़ प्रक्रिया में। लेंडर को आपके बारे में कुछ नहीं बताया गया।"

Relative days work too: "10 दिन पहले", "पिछले हफ्ते", "पिछले सोमवार", "10 days back". If the day or time is missing Gawah asks for just that part, and "याद नहीं" is accepted and said plainly in the read-back.

### Straight to the regulator, lender kept blind

Today a borrower must complain to the lender first, the same company whose agent harassed her. Gawah proposes a different process: it runs its own checks and sends verified complaints directly to the RBI Ombudsman (copy to the microfinance SRO). The lender is never told who complained.

- Six checks: identity, an active loan with that lender (credit-bureau check), that the call happened, the evidence, consistency (she heard the full read-back and said "हाँ"), and corroboration (other complaints; the lender's own call recording, which lenders must keep from 1 Jan 2027).
- Evidence grade A (a call Gawah recorded), B (her statement with an exact day and time) or C (less).
- Tier 1 goes in a fast lane, tier 2 goes with a request for the lender's recording, tier 3 is held and not sent.
- Every complaint's evidence is sealed in a SHA-256 hash chain; editing any word, time or order later breaks the seal.
- At filing, the regulator keeps its own receipt: the seal's final hash and what the letter said. The regulator checks a complaint against its receipt, not against the seal stored with it, so rewriting a complaint and recalculating every hash is still caught. The letter shows her receipt number. (In the prototype the regulator's copy is kept under a separate browser storage key; in production it would live on the regulator's server.)
- In the prototype the identity and credit-bureau checks are simulated and marked "डेमो". Under today's RBI Ombudsman scheme a complaint must first go to the lender; the letter says this process is a proposal.

### Changes after filing: added, never edited

A filed complaint is never edited, not even by her. On the letter ("इसमें कुछ जोड़ना या बदलना है") or in पूछिए ("शिकायत में कुछ जोड़ना है", "सवेरा वाली शिकायत वापस लेनी है") she says what to add, Gawah reads it back, and on "हाँ" it is appended to the sealed evidence after the original. The original statement always stays with the regulator.

- A rule-based check sorts each change into an addition, a softening ("गलती से बोल दिया", "धमकी नहीं दी") or a withdrawal ("रहने दो", "शिकायत वापस"). Anything unclear is saved as an addition.
- Softening or withdrawing does not close the case. A withdrawal shows as "वापसी का अनुरोध (RBI पुष्टि करेगा)", and the regulator sees a "possible pressure on borrower" alert asking it to call her from its own number. Any change within 7 days of filing gets a softer "changed soon after filing" note.
- So if the original no longer matches its seal, the change did not come through Gawah, because she has no way to edit it.

### Live witness mode (कॉल tab)

"लाइव कॉल रिकॉर्ड करें": hold a real recovery call on speaker next to the device. Gawah announces the recording out loud, transcribes the call as it happens and records the audio. "रोकिए" or saying "कॉल खत्म" ends it. Gawah then reads back each flagged line and asks "क्या यह एजेंट ने कहा था?", so her own words never count against her, reads back any payment promise, and files a grade-A complaint using the real time of the call.

### More than one kind of complaint

A router decides what the complaint is about before any field is filled. Loan-recovery harassment is the full module. A ration-shop module is defined and recognised ("यह राशन दुकान की शिकायत लगती है, सही?") but held in reserve; anything else is saved for the general public-grievance route (CPGRAMS) instead of breaking. New complaint types are added as data in `src/modules/registry.ts`.

### Regulator view

Open `/?view=regulator` (or Settings, नियामक का दृश्य) in a second tab: verified cases by tier, by rule and by lender, patterns across borrowers, pressure alerts when a complaint is softened or withdrawn after filing (with the original and each change), and a "Verify seal" button that rechecks each case against the regulator's receipt and says what changed. It updates when a complaint is filed in the other tab. Sample cases from other borrowers are clearly labelled.

### Recorded call (कॉल tab)

Three sample recovery calls are simulated with text-to-speech.

1. Disclosure: "यह कॉल ग्राहक की ओर से गवाह द्वारा रिकॉर्ड की जा रही है।"
2. The agent's line plays (for example "पैसे नहीं दिए तो घर आकर सबके सामने बेइज़्ज़ती करेंगे।") and she replies by voice.
3. Gawah reads back her promise: "आपने 5 तारीख तक 2,000 रुपये देने का वादा किया। सही है?"
4. The broken rules are shown, then "शिकायत भेज दूँ?" On "हाँ" a sealed, grade-A complaint is filed with the call transcript as evidence.
   If no rule was broken: "इस कॉल में RBI का कोई नियम नहीं टूटा। कॉल सहेज ली गई।"

### Ask (पूछिए tab)

"पूछिए, क्या जानना है?" She asks, for example, "कितनी शिकायतें भेजी हैं?" or "मेरी शिकायत का क्या हुआ?" and Gawah answers aloud only from her saved complaints and calls. She can point at one complaint by company ("सवेरा वाली"), by order ("दूसरी शिकायत") or by date ("5 दिसंबर वाली"), hear all of them ("सारी शिकायतें बताओ"), or ask about a saved ration complaint.
If it does not have the answer: "यह मेरे पास नहीं है।"

## What happens when speech fails

- Unclear or low-confidence speech: "आवाज़ साफ़ नहीं आई, एक बार फिर बोलिए।" and it listens again.
- A yes/no question answered with something else: "हाँ या नहीं में बताइए।" plus the question again.
- After two failed tries on a yes/no question, big हाँ / नहीं buttons appear.
- Silence: the question is repeated once, then "मैं यहीं हूँ, जब चाहें बोलिए।" and Gawah stops listening. Tapping the mic resumes from the same step.
- Ambiguous time ("10 बजे"): Gawah never guesses and asks "सुबह या रात?"
- The lender name is always confirmed before it goes into the letter.
- Tapping the mic while Gawah is speaking interrupts her and starts listening.
- No speech recognition in the browser: Gawah shows "Chrome में खोलें" and tap buttons.
- Nothing is ever filed without a clear "हाँ".

## The four RBI rules checked

The rulebook depends on the loan. Microfinance loans (the default) follow RBI's microfinance recovery-conduct rules; other loans (a credit card, personal, home, gold or vehicle loan, when she names one) follow the RBI circular of 12 August 2022 on recovery agents, which excludes microfinance loans.

1. No calls before 9 am or after 6 pm for microfinance loans (8 am to 7 pm for other loans).
2. No threats, abuse or intimidation.
3. No contacting family, friends or neighbours about the loan.
4. No repeated calls (3 or more in a day). Checked only if she mentions it.

Each rule is shown on the letter as broken, not broken or unsure; broken rules quote the words that broke them (hers, or the agent's from a recorded call).

## Project structure

| Path | What it does |
|---|---|
| `src/speech/` | Browser speech recognition and text-to-speech, plus the debug (typed) input |
| `src/parse/` | Hindi parsing: numbers, dates and times, complaint slots, yes/no |
| `src/rules.ts` | The four RBI rule checks |
| `src/complaint.ts` | Builds the complaint, read-back text and letter |
| `src/verify.ts` | Gawah's six checks, evidence grade and tier |
| `src/evidence.ts` | SHA-256 hash chain that seals the evidence |
| `src/receipts.ts` | The regulator's receipts and the seal check against them |
| `src/amend.ts` | Changes after filing: append-only amendments and the pressure alert |
| `src/modules/` | Module registry and router |
| `src/flow/witness.ts` | Live witness mode |
| `src/regulator.ts` | Regulator view aggregates and pattern alerts |
| `src/store.ts` | Saved complaints and calls (localStorage, no backend) |
| `src/flow/` | Voice flows (complaint, call, ask) as state tables and the runner that handles retries, silence and interrupts |
| `src/llm.ts` | Optional LLM slot extraction |

More detail: [ARCHITECTURE.md](ARCHITECTURE.md) ([PDF](docs/ARCHITECTURE.pdf)). Pitch deck: [docs/deck.pdf](docs/deck.pdf).

## Optional LLM (a fallback for understanding, never for deciding)

The rules engine is the primary system and the app works fully without any key. The settings screen accepts the URL, model name and API key of any OpenAI-compatible chat completions service, stored only in this browser (localStorage). With a key set, an LLM is asked only when the rules cannot settle something:

1. **What she wants:** she has filed complaints and talks about one in a way the rules cannot place (new incident, a change, a withdrawal, or a question). It sees her sentence and a short list of her complaints (number, company, date), nothing else.
2. **Gaps after her story:** one read of her whole story for fields the rules missed, instead of asking field by field.
3. **Corrections at the read-back:** when she says what is wrong and the rules cannot place it, one read of her story, the draft and her correction.
4. **A field answer** the rules could not read on the first try, with her story for context.
5. **Is this a threat?** When no strong phrase matched: the LLM only decides whether to ask her. A threat is recorded by a strong phrase or her own "हाँ", never by the LLM alone. Doubtful sentences are logged in the browser for a person to review (see ARCHITECTURE.md, 1b).

Guardrails: the LLM never decides whether a rule is broken, the tier, consent, filing or the seal. Its output is kept only where her own words back it (a company or the agent's words must have been said, a time needs a number she said, no future dates), a complaint number must be one of hers, and it can mark a change as more serious but never less. Everything it reads is read back to her and only her "हाँ" makes it real; the sealed evidence notes "AI सहायता से समझा" and the regulator sees "AI-assisted reading, confirmed by her". On any error, no key, or after a 4 second timeout, the rules stand.

## Limitations

- This is a prototype.
- Recovery calls are simulated with text-to-speech, not real phone calls.
- Complaints are not actually sent anywhere. Their status shows "भेजी गई (डेमो)".
- Browser speech recognition quality varies, and it needs Chrome and a network connection.
- The rules cover RBI-regulated lenders only.
- "सवेरा फाइनेंस" is a made-up lender used for the demo.

## Team

Team VandeMataram, for the hackathon "India Runs on Voice" (Scaler x Wispr).

## License

MIT. See [LICENSE](LICENSE).
