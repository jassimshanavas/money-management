import React, { useEffect, useState } from 'react';
import { Ico, Seg, Sheet, Note } from './kit';
import { P } from './icons';

// "Get the app": adding Spentro to the home screen before it's in the stores.
// Chrome (Android, and desktop Chrome or Edge) can install straight from the
// page with the event main.jsx keeps; iPhone only installs from the Share menu,
// so it gets the steps instead.

const G = {
  share: 'M12 3v11M8 7l4-4 4 4M6 11v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-8',
  addSquare: 'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM12 9v6M9 12h6',
  dots: 'M12 5v.01M12 12v.01M12 19v.01',
  phoneDown: 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 7v7M9.5 11.5 12 14l2.5-2.5',
  full: 'M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4',
  bolt: 'M13 3 5 14h6l-1 7 8-11h-6l1-7z',
};

export function installState() {
  const nav = typeof navigator === 'undefined' ? {} : navigator;
  const ua = nav.userAgent || '';
  const ios = /iPhone|iPad|iPod/i.test(ua) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  let standalone = false;
  try { standalone = window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true; } catch { /* old browser */ }
  const inApp = /FBAN|FBAV|Instagram|LinkedInApp|Snapchat|Line\/|WhatsApp|GSA\//i.test(ua);
  return { ios, android, standalone, inApp, installed: !!window.__spentroInstalled, prompt: window.__spentroInstall || null };
}

export function useInstall() {
  const [state, setState] = useState(installState);
  useEffect(() => {
    const refresh = () => setState(installState());
    window.addEventListener('spentro-install', refresh);
    let mq = null;
    try { mq = window.matchMedia('(display-mode: standalone)'); mq.addEventListener('change', refresh); } catch { mq = null; }
    return () => { window.removeEventListener('spentro-install', refresh); if (mq) mq.removeEventListener('change', refresh); };
  }, []);
  return state;
}

// A home screen with Spentro's icon dropping into place.
function HomeScreen() {
  return (
    <div aria-hidden="true" style={{ position: 'relative', flex: 'none', width: 112, height: 150, borderRadius: 26, padding: '18px 12px', background: 'linear-gradient(160deg,#DDEFEA,#BFDCD5)', border: '4px solid #0A1F1C', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridAutoRows: 24, gap: 8, alignContent: 'start' }}>
      <span style={{ position: 'absolute', top: 5, left: '50%', width: 30, height: 6, marginLeft: -15, borderRadius: 4, background: '#0A1F1C' }} />
      {Array.from({ length: 9 }, (_, i) => (i === 4 ? (
        <img key={i} className="sp-pop" src="/icons/icon-192.png" alt="" style={{ width: 24, height: 24, borderRadius: 7, animationDelay: '.45s', boxShadow: '0 6px 12px -4px rgba(5,46,41,.6)' }} />
      ) : (
        <span key={i} className="sp-fade" style={{ width: 24, height: 24, borderRadius: 7, background: 'rgba(255,255,255,.62)', animationDelay: `${i * 0.03}s` }} />
      )))}
    </div>
  );
}

function Glyph({ d, word }) {
  return (
    <span aria-hidden="true" style={{ flex: 'none', minWidth: 48, height: 48, padding: '0 6px', borderRadius: 16, background: '#F1F7F5', border: '1px solid #DCE8E5', color: '#0A6CFF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {word ? <span style={{ padding: '4px 9px', borderRadius: 999, background: '#0A6CFF', color: '#FFFFFF', fontSize: 11, fontWeight: 700 }}>{word}</span> : <Ico d={d} size={22} stroke={2} />}
    </span>
  );
}

const STEPS = {
  iphone: [
    { d: G.share, title: 'Tap Share', sub: 'In Safari\'s toolbar or "More" menu' },
    { d: G.addSquare, title: 'Add to Home Screen', sub: 'Scroll the list to find it' },
    { word: 'Add', title: 'Tap Add', sub: 'Spentro lands on your home screen' },
  ],
  android: [
    { d: G.dots, title: 'Open the menu', sub: '⋮ at the top right in Chrome' },
    { d: G.phoneDown, title: 'Install app', sub: 'Or "Add to Home screen"' },
    { word: 'Install', title: 'Tap Install', sub: 'Spentro joins your apps' },
  ],
};

export function InstallSheet({ onClose }) {
  const st = useInstall();
  const [phone, setPhone] = useState(st.ios ? 'iphone' : 'android');
  const [result, setResult] = useState(st.installed ? 'accepted' : '');
  const [asking, setAsking] = useState(false);

  const install = async () => {
    const event = st.prompt;
    if (!event) return;
    setAsking(true);
    try {
      await event.prompt();
      const choice = await event.userChoice;
      setResult(choice && choice.outcome === 'accepted' ? 'accepted' : 'dismissed');
    } catch (err) {
      console.warn('Spentro: install prompt failed', err);
      setResult('dismissed');
    } finally {
      window.__spentroInstall = null; // each offer can be used once
      window.dispatchEvent(new Event('spentro-install'));
      setAsking(false);
    }
  };

  if (st.standalone) {
    return (
      <Sheet title="You're in the app" sub="Spentro is on your home screen" onClose={onClose}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '6px 2px' }}>
          <span className="sp-ic sp-pop" style={{ width: 52, height: 52, background: '#DDF3EC', color: '#067647' }}><Ico d={P.check} size={24} stroke={2.6} /></span>
          <span style={{ fontSize: 13, color: '#37524E', lineHeight: 1.5 }}>Open it any time from its icon.</span>
        </div>
        <button type="button" className="sp-btn sp-btn-dark" onClick={onClose} style={{ width: '100%', height: 52 }}>Done</button>
      </Sheet>
    );
  }

  const steps = STEPS[phone];
  return (
    <Sheet title="Get the app" sub="Add Spentro to your home screen" label="Get the app" onClose={onClose}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <HomeScreen />
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[[G.full, 'Full screen'], [P.home, 'Own icon'], [G.bolt, 'Opens instantly']].map(([d, t], i) => (
            <li key={t} className="sp-rise" style={{ animationDelay: `${0.15 + i * 0.08}s`, display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
              <span className="sp-ic" style={{ width: 30, height: 30, background: '#E7F5F1', color: '#0B5A4F' }}><Ico d={d} size={15} stroke={2.2} /></span>{t}
            </li>
          ))}
        </ul>
      </div>

      {result === 'accepted' ? (
        <Note>Installed. Open Spentro from your home screen or app list.</Note>
      ) : st.prompt ? (
        <button type="button" className="sp-btn sp-btn-dark" onClick={install} disabled={asking} style={{ width: '100%', height: 56 }}>
          <Ico d={G.phoneDown} size={18} stroke={2.2} />{asking ? 'Opening…' : 'Install Spentro'}
        </button>
      ) : null}
      {result === 'dismissed' && <Note tone="warn">Not installed. You can try again from the browser menu any time.</Note>}

      {result !== 'accepted' && (
        <>
          <Seg label="Phone" value={phone} onChange={setPhone} options={[{ id: 'iphone', label: 'iPhone' }, { id: 'android', label: 'Android' }]} />
          {phone === 'iphone' && st.ios && st.inApp && <Note tone="warn">Open this page in Safari first. Apps like Instagram can't add to the home screen.</Note>}
          <ol key={phone} aria-label={phone === 'iphone' ? 'Steps on iPhone' : 'Steps on Android'} style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {steps.map((s, i) => (
              <li key={s.title} className="sp-rise" style={{ animationDelay: `${0.05 + i * 0.09}s`, display: 'flex', alignItems: 'center', gap: 12, padding: 8, borderRadius: 20, background: '#FFFFFF', border: '1px solid #EDF3F1' }}>
                <span aria-hidden="true" style={{ flex: 'none', width: 24, height: 24, borderRadius: 999, background: '#0B3F38', color: '#8CF3DA', fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
                <Glyph d={s.d} word={s.word} />
                <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <strong style={{ fontSize: 14, fontWeight: 600 }}>{s.title}</strong>
                  <span style={{ fontSize: 12, color: '#526663' }}>{s.sub}</span>
                </span>
              </li>
            ))}
          </ol>
          <p style={{ margin: 0, fontSize: 12, color: '#526663', textAlign: 'center' }}>
            {phone === 'iphone' ? 'Sign in once inside the app. It keeps its own sign-in.' : 'Sign in once inside the app if it asks.'}
          </p>
        </>
      )}
    </Sheet>
  );
}

// The row in Menu, and the link on the welcome screen.
export function InstallEntry({ variant = 'row' }) {
  const st = useInstall();
  const [open, setOpen] = useState(false);
  if (st.standalone) return null;
  return (
    <>
      {variant === 'row' ? (
        <button type="button" onClick={() => setOpen(true)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 14, padding: '12px 14px', borderRadius: 30, background: 'linear-gradient(135deg,#0B3F38,#0F6D60)', color: '#FFFFFF', textAlign: 'left' }}>
          <img src="/icons/icon-192.png" alt="" style={{ width: 44, height: 44, borderRadius: 13, flex: 'none', boxShadow: '0 0 0 2px rgba(255,255,255,.18)' }} />
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <strong style={{ fontSize: 15, fontWeight: 600 }}>Get the app</strong>
            <span style={{ fontSize: 12, color: '#C6EEE4' }}>Add Spentro to your home screen</span>
          </span>
          <Ico d={P.chevron} size={16} stroke={2.4} color="#8CF3DA" />
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} style={{ height: 44, padding: '0 16px', borderRadius: 999, border: '1px solid #CFE0DC', background: '#FFFFFF', color: '#0A1F1C', fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <img src="/icons/icon-192.png" alt="" style={{ width: 22, height: 22, borderRadius: 6 }} />Get the app
        </button>
      )}
      {open && <InstallSheet onClose={() => setOpen(false)} />}
    </>
  );
}
