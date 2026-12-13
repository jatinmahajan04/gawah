// The app's single flow runner, wired to the real speech modules.
import { Runner } from './flow/runner';
import { hear, isDebugMode, isRecognitionSupported } from './speech';
import { cancelSarvam, listenWithSarvam, speakWithSarvam } from './speech/sarvam';
import { loadStore } from './store';
import { activeLang } from './language';
import { DEMO_LENDER } from './flow/call';
import { classifyIntentLLM, correctDraftLLM, extractSlotsLLM, getLlmConfig, judgeThreatLLM } from './llm';
import { isWitnessSupported, recordCall } from './speech/witness';

export const debugMode = isDebugMode();
/** Real mic available (debug mode always "has" input via the typed box). */
export const speechSupported = isRecognitionSupported();

/** Names Saaras should listen for: her earlier lenders, so "शौनक" is not heard as "रौनक". */
const lenderNames = () => [DEMO_LENDER, ...loadStore().complaints.map((c) => c.slots?.lender ?? '')];

export const runner = new Runner({
  speak: speakWithSarvam,
  cancelSpeech: cancelSarvam,
  hear: (o) => (debugMode ? hear({ long: o?.long }) : listenWithSarvam(() => hear({ long: o?.long, lang: activeLang() }), lenderNames)),
  now: () => new Date(),
  recognitionSupported: debugMode || speechSupported,
  // The optional LLM fallbacks: each does nothing (and costs nothing) until a key is set in Settings.
  llmExtract: (text) => (getLlmConfig() ? extractSlotsLLM(text, { now: new Date() }) : Promise.resolve({})),
  llmIntent: (text, list) => (getLlmConfig() ? classifyIntentLLM(text, list, { now: new Date() }) : Promise.resolve(null)),
  llmCorrect: (story, draft, correction) =>
    getLlmConfig() ? correctDraftLLM(story, draft, correction, { now: new Date() }) : Promise.resolve({}),
  llmThreat: (text) => (getLlmConfig() ? judgeThreatLLM(text, { now: new Date() }) : Promise.resolve(null)),
  ...(isWitnessSupported() ? { recordCall } : {}),
});
