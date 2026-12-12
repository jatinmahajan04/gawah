import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { runner, debugMode, speechSupported } from './runtime';
import { complaintFlow } from './flow/complaint';
import { callFlow, type Scenario } from './flow/call';
import { amendFlow, askFlow } from './flow/ask';
import { witnessFlow } from './flow/witness';
import type { Screen } from './flow/types';
import { clearStore } from './store';
import { clearDebugQueue, installDebugHooks } from './speech';
import { Caption, Conversation, MicButton, TextFallback, YesNoButtons } from './components/Parts';
import {
  CallPicker,
  CallScreen,
  ComplaintList,
  DebugPanel,
  HomeHero,
  LetterView,
  SettingsScreen,
  StartOverlay,
} from './components/Screens';
import { BackIcon, DocIcon, GawahMark, GearIcon, HomeIcon, PhoneIcon, QuestionIcon } from './components/Icons';

const startComplaint = (greet: boolean) => void runner.start(complaintFlow, { greet });
const startAsk = () => void runner.start(askFlow, undefined);
const startAmend = (ref: string) => void runner.start(amendFlow, { amendRef: ref });
const playCall = (scenario: Scenario) => void runner.start(callFlow, { scenario });
const startWitness = () => void runner.start(witnessFlow, undefined);
const stopWitness = () => runner.stopWitness();

let booted = false;

const TITLE: Partial<Record<Screen, string>> = {
  list: 'शिकायतें',
  call: 'रिकॉर्ड कॉल',
  ask: 'पूछिए',
  letter: 'शिकायत पत्र',
  settings: 'सेटिंग',
};

export default function App() {
  const snap = useSyncExternalStore(runner.subscribe, runner.getSnapshot);
  const [started, setStarted] = useState(debugMode);
  const contentRef = useRef<HTMLElement>(null);
  const letterRef = snap.letter?.ref;

  // A new screen (or a newly filed letter) starts at the top, not where the conversation was scrolled.
  useEffect(() => {
    if (snap.screen !== 'home' && snap.screen !== 'complaint' && snap.screen !== 'ask') contentRef.current?.scrollTo?.({ top: 0 });
  }, [snap.screen, letterRef]);

  useEffect(() => {
    if (booted) return;
    booted = true;
    installDebugHooks();
    // Debug mode skips the start overlay (no user gesture needed for typed input).
    if (debugMode) startComplaint(true);
  }, []);

  const begin = () => {
    setStarted(true);
    startComplaint(true); // inside the tap: speechSynthesis is allowed now
  };

  const onMic = () => {
    if (runner.micTap()) return;
    if (snap.screen === 'ask') startAsk();
    else startComplaint(false);
  };

  const screen = snap.screen;
  const conversational = screen === 'home' || screen === 'complaint' || screen === 'ask';
  const inCall = screen === 'call' && snap.call;
  const showBack = screen === 'letter' || screen === 'settings' || Boolean(inCall);

  const back = () => {
    if (screen === 'letter') runner.navigate('list');
    else if (inCall) runner.navigate('call', 'pick');
    else runner.navigate('home');
  };

  let body: ReactNode = null;
  if (screen === 'letter' && snap.letter) body = <LetterView c={snap.letter} onBack={back} onAmend={snap.flow ? undefined : () => startAmend(snap.letter!.ref)} />;
  else if (screen === 'list') body = <ComplaintList onOpen={(c) => runner.openLetter(c)} />;
  else if (screen === 'call') body = snap.call ? (
      <CallScreen call={snap.call} active={snap.flow !== null} onBack={back} onStop={stopWitness} />
    ) : (
      <CallPicker onPlay={playCall} onLive={startWitness} />
    );
  else if (screen === 'settings')
    body = (
      <SettingsScreen
        onReset={() => {
          clearStore();
          clearDebugQueue();
          runner.resetView();
          runner.navigate('settings');
        }}
      />
    );
  else if (screen === 'ask' && snap.log.length === 0)
    body = (
      <div className="hero">
        <div className="hero__mark">
          <QuestionIcon size={88} />
        </div>
      </div>
    );
  else if (snap.log.length === 0) body = <HomeHero />;

  return (
    <div className="stage">
      <div
        className={`phone screen--${screen}`}
        data-testid="app"
        data-flow={screen}
        data-state={snap.state}
        data-idle={snap.idle ? 'true' : 'false'}
        data-listening={snap.listening ? 'true' : 'false'}
        data-speaking={snap.speaking ? 'true' : 'false'}
        data-ask={snap.showYesNo ? 'true' : 'false'}
      >
        <header className="topbar">
          {showBack ? (
            <button type="button" className="icon-btn" data-testid="nav-back" aria-label="वापस" onClick={back}>
              <BackIcon size={30} />
            </button>
          ) : (
            <span className="topbar__mark" aria-hidden="true">
              <GawahMark size={30} />
            </span>
          )}
          <span className="topbar__title">{TITLE[screen] ?? 'गवाह'}</span>
          <button
            type="button"
            className="icon-btn"
            data-testid="nav-settings"
            aria-label="सेटिंग"
            onClick={() => runner.navigate('settings')}
          >
            <GearIcon size={28} />
          </button>
        </header>

        {!speechSupported && !debugMode && (
          <div className="banner" data-testid="banner-chrome" role="status">
            Chrome में खोलें
          </div>
        )}
        {snap.error && (
          <div className="banner banner--error" data-testid="mic-error" role="alert">
            {snap.error}
          </div>
        )}

        <main className="content" ref={contentRef}>
          {body}
          <Conversation log={snap.log} hidden={!conversational} echo={snap.caption?.text} />
        </main>

        {screen !== 'settings' && <Caption snap={snap} />}

        {screen !== 'settings' && (
          <div className={`dock${snap.showYesNo ? ' dock--yesno' : ''}`}>
            {snap.showYesNo && <YesNoButtons onYes={() => runner.inject('हाँ')} onNo={() => runner.inject('नहीं')} />}
            {snap.showText && !snap.showYesNo && <TextFallback onSend={(t) => runner.inject(t)} />}
            <MicButton
              snap={snap}
              onTap={onMic}
              big={conversational && !snap.showYesNo}
              label={screen === 'list' && !snap.flow ? 'नई शिकायत' : 'बोलिए'}
            />
          </div>
        )}

        <nav className="tabs" aria-label="मेनू">
          <button
            type="button"
            className={`tab${screen === 'home' || screen === 'complaint' ? ' tab--on' : ''}`}
            data-testid="nav-home"
            onClick={() => runner.navigate('home')}
          >
            <HomeIcon size={30} />
            <span>होम</span>
          </button>
          <button
            type="button"
            className={`tab${screen === 'list' || screen === 'letter' ? ' tab--on' : ''}`}
            data-testid="nav-complaints"
            onClick={() => runner.navigate('list')}
          >
            <DocIcon size={30} />
            <span>शिकायत</span>
          </button>
          <button
            type="button"
            className={`tab${screen === 'call' ? ' tab--on' : ''}`}
            data-testid="nav-calls"
            onClick={() => runner.navigate('call', 'pick')}
          >
            <PhoneIcon size={30} />
            <span>कॉल</span>
          </button>
          <button
            type="button"
            className={`tab${screen === 'ask' ? ' tab--on' : ''}`}
            data-testid="nav-ask"
            onClick={startAsk}
          >
            <QuestionIcon size={30} />
            <span>पूछिए</span>
          </button>
        </nav>

        {debugMode && <DebugPanel />}
        {!started && <StartOverlay onStart={begin} />}
      </div>
    </div>
  );
}
