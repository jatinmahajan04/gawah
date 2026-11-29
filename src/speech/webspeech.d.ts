// Minimal Web Speech API typings. lib.dom ships the event/result types but not the
// SpeechRecognition class itself, so we declare our own (prefixed to avoid clashes).

interface WebSpeechAlternative {
  readonly transcript: string;
  readonly confidence: number;
}

interface WebSpeechResult {
  readonly length: number;
  readonly isFinal: boolean;
  item(index: number): WebSpeechAlternative;
  [index: number]: WebSpeechAlternative;
}

interface WebSpeechResultList {
  readonly length: number;
  item(index: number): WebSpeechResult;
  [index: number]: WebSpeechResult;
}

interface WebSpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: WebSpeechResultList;
}

interface WebSpeechRecognitionErrorEvent extends Event {
  /** 'no-speech' | 'aborted' | 'audio-capture' | 'network' | 'not-allowed' | 'service-not-allowed' | ... */
  readonly error: string;
  readonly message?: string;
}

interface WebSpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: WebSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: WebSpeechRecognitionErrorEvent) => void) | null;
  onend: ((ev: Event) => void) | null;
  onspeechstart: ((ev: Event) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface WebSpeechRecognitionCtor {
  new (): WebSpeechRecognition;
}

interface Window {
  SpeechRecognition?: WebSpeechRecognitionCtor;
  webkitSpeechRecognition?: WebSpeechRecognitionCtor;
}
