// The app's single flow runner, wired to the real speech modules.
import { Runner } from './flow/runner';
import { cancelSpeech, hear, isDebugMode, isRecognitionSupported, speak } from './speech';
import { classifyIntentLLM, correctDraftLLM, extractSlotsLLM, getLlmConfig } from './llm';
import { isWitnessSupported, recordCall } from './speech/witness';

export const debugMode = isDebugMode();
/** Real mic available (debug mode always "has" input via the typed box). */
export const speechSupported = isRecognitionSupported();

export const runner = new Runner({
  speak,
  cancelSpeech,
  hear: (o) => hear({ long: o?.long }),
  now: () => new Date(),
  recognitionSupported: debugMode || speechSupported,
  // The optional LLM fallbacks: each does nothing (and costs nothing) until a key is set in Settings.
  llmExtract: (text) => (getLlmConfig() ? extractSlotsLLM(text, { now: new Date() }) : Promise.resolve({})),
  llmIntent: (text, list) => (getLlmConfig() ? classifyIntentLLM(text, list, { now: new Date() }) : Promise.resolve(null)),
  llmCorrect: (story, draft, correction) =>
    getLlmConfig() ? correctDraftLLM(story, draft, correction, { now: new Date() }) : Promise.resolve({}),
  ...(isWitnessSupported() ? { recordCall } : {}),
});
