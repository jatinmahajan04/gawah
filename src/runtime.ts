// The app's single flow runner, wired to the real speech modules.
import { Runner } from './flow/runner';
import { cancelSpeech, hear, isDebugMode, isRecognitionSupported, speak } from './speech';
import { extractSlotsLLM, getLlmConfig } from './llm';

export const debugMode = isDebugMode();
/** Real mic available (debug mode always "has" input via the typed box). */
export const speechSupported = isRecognitionSupported();

export const runner = new Runner({
  speak,
  cancelSpeech,
  hear: () => hear(),
  now: () => new Date(),
  recognitionSupported: debugMode || speechSupported,
  llmExtract: (text) => (getLlmConfig() ? extractSlotsLLM(text, { now: new Date() }) : Promise.resolve({})),
});
