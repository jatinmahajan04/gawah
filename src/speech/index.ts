export { listen, isRecognitionSupported, normalizeAlternatives, DEFAULT_SILENCE_MS } from './listen';
export type { ListenHandle, ListenLang, ListenOptions } from './listen';
export { speak, cancelSpeech, isSynthesisSupported, chunkText, safetyTimeoutMs } from './speak';
export type { SpeakOptions, Voice } from './speak';
export {
  hear,
  isDebugMode,
  setDebugMic,
  onListeningChange,
  isListening,
  pushDebugText,
  pushDebugLowConfidence,
  pushDebugSilence,
  clearDebugQueue,
} from './input';
export { installDebugHooks } from './debug';
export type { GawahDebugApi } from './debug';
