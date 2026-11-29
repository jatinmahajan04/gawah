// Exposes the debug bus on window.gawahDebug so Playwright / the console can drive flows.
import { clearDebugQueue, isDebugMode, isListening, pushDebugLowConfidence, pushDebugSilence, pushDebugText } from './input';

export type GawahDebugApi = {
  text: (t: string) => void;
  low: (t: string) => void;
  silence: () => void;
  clear: () => void;
  isListening: () => boolean;
};

/** Install window.gawahDebug when ?debug=1. Returns true if installed. */
export function installDebugHooks(): boolean {
  if (typeof window === 'undefined' || !isDebugMode()) return false;
  const api: GawahDebugApi = {
    text: pushDebugText,
    low: pushDebugLowConfidence,
    silence: pushDebugSilence,
    clear: clearDebugQueue,
    isListening,
  };
  (window as unknown as { gawahDebug: GawahDebugApi }).gawahDebug = api;
  return true;
}
