# Gawah architecture and module contract

All shared types live in `src/types.ts`. Every module below is plain TypeScript with no React imports
unless noted, so it can be unit tested with Vitest. No backend; data in localStorage.

## src/parse (pure functions, no DOM)

### numbers.ts
- `parseNumber(text: string): number | null` — the first number in the text.
  Handles ASCII and Devanagari digits with commas (`2,000`, `२०००`), Hindi words 0-99 (एक, दो, ... निन्यानवे,
  with common spelling variants), सौ / हज़ार / हजार / लाख multipliers, डेढ़ (1.5x), ढाई (2.5x), साढ़े N (N+0.5)x,
  सवा (N+0.25), पौने (N-0.25), and English words (two thousand, fifteen hundred, five).
  Examples: दो हज़ार = 2000, डेढ़ हज़ार = 1500, ढाई सौ = 250, साढ़े तीन सौ = 350, two thousand = 2000.
- `extractNumbers(text: string): { value: number; text: string; index: number }[]` — all numbers in order.
- `numberToHindiWord(n: number): string` — 1..10 at least (एक, दो, तीन, चार, ...), for read-back ("तीन नियमों").

### datetime.ts
- `parseDateTime(text: string, opts: { now: Date; mode: DateMode }): ParsedDateTime | null`
  - Day: आज; कल / परसों (past mode = -1/-2 days, future mode = +1/+2); weekday names in Hindi and English
    (सोमवार ... रविवार, monday ...): past = most recent past day (not today), future = next one (not today);
    "28 नवंबर" / "28 november" / "28/11"; "5 तारीख" = in future mode the next 5th (this month if still ahead,
    else next month), in past mode the most recent 5th.
  - Time: "10 बजे", "10:30", "साढ़े 9 बजे" (9:30), "सवा 8" (8:15), "पौने 7" (6:45), "9.15", "9:15 pm",
    Hindi number words before बजे ("दस बजे").
  - Part of day: सुबह -> am; दोपहर, शाम, रात -> pm (रात 12 = 0:00, दोपहर 12 = 12:00); am/pm/a.m. also.
    Hour 13-23 or 0 is already unambiguous. Hour 1-12 with no part of day -> `ampmKnown: false`.
  - Returns null if neither a day nor a time was found.
- `parsePeriodAnswer(text: string): Period | null` — answer to "सुबह या रात?" (सुबह -> am; दोपहर/शाम/रात -> pm; also morning/night).
- `applyPeriod(dt: ParsedDateTime, p: Period): ParsedDateTime` — converts raw hour to 24h, sets ampmKnown true.
- `mergeDateTime(a?: ParsedDateTime, b?: ParsedDateTime): ParsedDateTime | undefined` — b fills/overrides parts.
- `formatDateTimeHi(dt: ParsedDateTime): string` — e.g. "28 नवंबर रात 10 बजे", "28 नवंबर सुबह 7:30 बजे".
- `toLocalISO(d: Date): string` / `ymd(d: Date): string` helpers.

### slots.ts
- `extractSlots(text: string, opts: { now: Date }): Slots` — everything found in one complaint utterance.
  - lender: 1-3 words before फाइनेंस/फ़ाइनेंस/finance/फाइनेंस/बैंक/bank/कैपिटल/capital/क्रेडिट/credit/माइक्रोफाइनेंस/
    फिनकॉर्प/fincorp, normalised to Devanagari display ("savera finance" -> "सवेरा फाइनेंस" via a small transliteration map
    for the demo name; otherwise keep as heard).
  - datetime: parseDateTime with mode 'past'.
  - agentSaid: text after "कहा कि"/"बोला कि"/"बोले कि"/"कहा"/"धमकी दी कि", up to "और मेरे"/", और"/end; if none but a threat
    keyword is present, the clause containing it.
  - familyContacted / familyEvidence: family keywords (भाई, बहन, पति, पड़ोसी, घरवाले, रिश्तेदार, बेटा, बेटी, सास, ससुर,
    पापा, माँ, दोस्त) with a contact verb or "बता देंगे" -> true with the clause as evidence.
  - callCount: only when she says a count with "बार"/"कॉल"/"फ़ोन" ("5 बार फ़ोन किया", "तीन कॉल").
- `answerForSlot(slot: RequiredSlot, text: string, opts: { now: Date }): Partial<Slots>` — interpret the reply to the
  question for one slot (lender: whole answer minus fillers like "से लिया है", "मैंने"; datetime: parseDateTime past;
  agentSaid: whole answer; familyContacted: yes/no via yesno, or family keyword = true, "किसी से नहीं" = false).
- `missingSlots(s: Slots): RequiredSlot[]` — in order lender, datetime, agentSaid, familyContacted.
  datetime counts as missing if absent or has no hour; ampm ambiguity is handled separately by the flow.
- `QUESTIONS: Record<RequiredSlot, string>` — the exact Hindi questions from the spec.
- `extractPromise(text: string, opts: { now: Date }): { amount?: number; date?: string; text: string } | null` —
  "5 तारीख तक 2,000 रुपये दे दूँगी" -> amount 2000, date next 5th (future mode).
- `formatPromiseHi(p): string` — "आपने 5 तारीख तक 2,000 रुपये देने का वादा किया। सही है?" body without the question.

### yesno.ts
- `parseYesNo(input: string | string[] | Alternative[]): 'yes' | 'no' | null`
  Yes: हाँ, हां, haan, han, जी, हाँ जी, ठीक है, सही है, yes, ok, okay (alone, or leading the utterance with nothing negative after).
  No: नहीं, ना, nahi, nahin, गलत, no. Uncertain (पता नहीं, बाद में, शायद, सोच के, रुको) -> null even though it contains नहीं.
  Checks every alternative: yes only if at least one alternative is yes and none is no/uncertain; same for no.
  Anything else -> null. Never yes without a clear yes word.

## src/rules.ts
- `checkRules(input: RuleInput): RuleResult[]` — always 4 results, ids 1..4.
  1. Call before 8:00 or after 19:00 (19:00 itself passes; 19:01 fails). unsure if no hour or ampm unknown.
  2. Threat/abuse keywords: बेइज़्ज़ती (and बेइज्जती, बेइजती), धमकी, उठा लेंगे, पुलिस, गाली, मारेंगे, घर आएंगे / घर आकर,
     जेल, देख लेंगे, इज़्ज़त. fail with the matched sentence as evidence, else pass.
  3. familyContacted true or keywords भाई, पति, पड़ोसी, घरवाले, रिश्तेदार, बता देंगे -> fail; familyContacted false -> pass;
     else pass (no sign of it).
  4. callCount >= 3 -> fail; known < 3 -> pass; unknown -> unsure.
- `brokenRules(r: RuleResult[]): RuleResult[]`
- `RULE_TEXT` — Hindi and English titles.

## src/complaint.ts
- `readBackText(slots: Slots, rules: RuleResult[]): string` — "आपकी शिकायत: 28 नवंबर रात 10 बजे, सवेरा फाइनेंस के एजेंट ने
  धमकी दी और आपके भाई को फ़ोन किया। यह RBI के तीन नियमों के ख़िलाफ़ है। भेज दूँ?" When no rule broken: says plainly
  "इसमें RBI का कोई नियम टूटा हुआ नहीं दिखता। फिर भी रिकॉर्ड सहेज दूँ?".
- `makeRef(now: Date, seq: number): string` — GW-YYYYMMDD-NNN.
- `buildComplaint(args: { slots; rules; now: Date; seq: number; source; evidence?; status }): Complaint` — letterHi + letterEn
  to "The Grievance Redressal Officer, <lender>" with all fields, every broken rule (with RBI circular 12 Aug 2022 cited),
  evidence quotes, call transcript if any, ref, and footer "Demo: not actually sent".

## src/store.ts
- `loadStore(): StoreData`, `saveComplaint(c)`, `saveCall(c)`, `savePromise(p)`, `updateCall(id, patch)`,
  `nextSeq(now: Date): number` (complaints already filed that day + 1), `clearStore()`. Key `gawah:v1`. All access in try/catch.
- `answerQuestion(text: string, data: StoreData): string` — for पूछिए. "मैंने क्या वादा किया था?" -> reads the latest
  promise; "कितनी शिकायतें भेजी हैं?" -> "आपने N शिकायतें भेजी हैं।" (+ latest ref/lender); "आखिरी शिकायत" -> its summary;
  "कितनी कॉल रिकॉर्ड" -> count. Otherwise "यह मेरे पास नहीं है।". Only from saved data.

## src/speech (browser)
- `isRecognitionSupported(): boolean`, `isSynthesisSupported(): boolean`.
- `listen(opts?: { lang?: 'hi-IN' | 'en-IN'; silenceMs?: number }): { result: Promise<ListenResult>; abort(): void }`
  interimResults false, maxAlternatives 3, continuous false, 8000 ms default silence timeout -> { kind: 'silence' }.
- `speak(text: string, opts?: { voice?: 'gawah' | 'lender' }): Promise<void>` — hi-IN voice, resolves on end/cancel/error
  and also after a length-based safety timeout so a flow never hangs. `cancelSpeech()` stops it.
- `src/speech/input.ts` — the input bus. `hear(opts)` returns the next ListenResult either from the mic or, in debug mode
  (?debug=1), from text typed in the debug box (`pushDebugText(text)`, `pushDebugSilence()`), which are wrapped as
  `{kind:'speech', alternatives:[{transcript, confidence:1}]}`. Both go through the same flow pipeline.

## src/flow (state machines, React-free)
Each flow is an explicit table of states. Every state defines: `say` (what Gawah says), `expect` (what it listens for:
free text, yes/no, period, a slot), `onInput`, `onUnclear` (empty or top confidence < 0.5 -> "आवाज़ साफ़ नहीं आई, एक बार
फिर बोलिए।"), `onSilence` (first: repeat prompt once; second: "मैं यहीं हूँ, जब चाहें बोलिए।" and stop), and `onNo`.
- complaintFlow: greeting -> collect -> askMissing(slot) -> askPeriod -> confirmLender -> readBack -> confirm -> filed |
  editWhich -> askMissing(edited slot) -> readBack. Two unclear results on a yes/no question -> show big हाँ / नहीं buttons.
- callFlow: disclosure -> lender lines (TTS) with borrower replies by mic -> promiseReadBack -> rules -> offerComplaint ->
  (complaint pre-filled from call, transcript attached) readBack -> confirm -> filed.
- askFlow: listen -> answerQuestion -> speak.
A runner (`src/flow/runner.ts`) drives a flow: speaks, hears, transitions, and emits events the UI renders.
