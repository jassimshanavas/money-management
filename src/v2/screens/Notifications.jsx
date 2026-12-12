import React, { useMemo, useState } from 'react';
import { format, isToday, isYesterday } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { BackLink, Ico } from '../ui/kit';
import { P } from '../ui/icons';
import { toDate } from '../lib/finance';

const LOOK = {
  warning: ['#8A4F00', '#FDF0D5', P.warn],
  error: ['#9F3412', '#FDE4DD', P.alert],
  success: ['#075E46', '#DDF3EC', P.check],
  info: ['#1E40AF', '#E4ECFD', P.info],
};

const groupOf = (d) => (!d ? 'Earlier' : isToday(d) ? 'Today' : isYesterday(d) ? 'Yesterday' : 'Earlier');
const timeOf = (d) => {
  if (!d) return '';
  if (isToday(d) || isYesterday(d)) return format(d, 'h:mm a');
  return format(d, d.getFullYear() === new Date().getFullYear() ? 'd MMM' : 'd MMM yyyy');
};

export default function Notifications() {
  const { notifications = [], markNotificationRead, deleteNotification, clearAllNotifications } = useApp();
  const [confirm, setConfirm] = useState(false);
  const [leaving, setLeaving] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const list = useMemo(
    () => [...notifications].sort((a, b) => ((toDate(b.createdAt) || 0) - (toDate(a.createdAt) || 0))),
    [notifications],
  );
  const unread = list.filter((n) => !n.read).length;
  const groups = ['Today', 'Yesterday', 'Earlier']
    .map((name) => ({ name, items: list.filter((n) => groupOf(toDate(n.createdAt)) === name) }))
    .filter((g) => g.items.length);

  const fail = (err) => { console.error('Spentro: notification update failed', err); setError("Couldn't update notifications. Check your connection and try again."); };

  const read = (n) => { if (!n.read) Promise.resolve(markNotificationRead(n.id)).catch(fail); };

  const readAll = async () => {
    setBusy(true); setError('');
    try { await Promise.all(list.filter((n) => !n.read).map((n) => markNotificationRead(n.id))); } catch (err) { fail(err); }
    setBusy(false);
  };

  const remove = (n) => {
    setLeaving((l) => ({ ...l, [n.id]: true }));
    setTimeout(() => {
      Promise.resolve(deleteNotification(n.id)).catch((err) => {
        fail(err);
        setLeaving((l) => ({ ...l, [n.id]: false }));
      });
    }, 320);
  };

  const clearAll = async () => {
    setBusy(true); setError('');
    try { await clearAllNotifications(); setConfirm(false); } catch (err) { fail(err); }
    setBusy(false);
  };

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/" label="Back" />
        {list.length > 0 && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={readAll} disabled={!unread || busy} style={{ height: 46 }}>Mark all read</button>
            <button type="button" className="sp-btn sp-btn-danger sp-btn-sm" onClick={() => setConfirm(true)} disabled={busy} style={{ height: 46 }}>Clear all</button>
          </div>
        )}
      </div>
      <h1 className="sp-title sp-rise">Notifications</h1>
      <p className="sp-sub sp-rise sp-d1">{!list.length ? 'Nothing new' : unread ? `${unread} unread` : 'All read'}</p>

      {error && <div className="sp-pop" role="alert" style={{ margin: '14px 16px 0', padding: '12px 14px', borderRadius: 16, background: '#FDEDE7', color: '#9F3412', fontSize: 13, fontWeight: 600 }}>{error}</div>}

      {confirm && (
        <div className="sp-card sp-pop" role="alertdialog" aria-label="Clear all notifications" style={{ display: 'flex', flexDirection: 'column', gap: 12, background: '#0A1F1C', borderColor: '#0A1F1C', color: '#FFFFFF' }}>
          <strong style={{ fontSize: 16, fontWeight: 600 }}>Clear all {list.length} notifications?</strong>
          <span style={{ fontSize: 13, color: '#9FC9BF' }}>This can't be undone. Your entries, budgets and bills aren't affected.</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="sp-btn" onClick={() => setConfirm(false)} disabled={busy} style={{ flex: 1, background: '#FFFFFF', color: '#0A1F1C' }}>Keep them</button>
            <button type="button" className="sp-btn" onClick={clearAll} disabled={busy} style={{ flex: 1, background: '#C2410C', color: '#FFFFFF' }}>{busy ? 'Clearing…' : 'Clear all'}</button>
          </div>
        </div>
      )}

      {groups.map((g, gi) => (
        <div key={g.name} className={`sp-rise sp-d${Math.min(5, gi + 2)}`}>
          <div className="sp-label" style={{ marginBottom: 8 }}>{g.name}</div>
          <section style={{ margin: '0 16px', padding: '4px 6px', borderRadius: 28, background: '#FFFFFF', border: '1px solid #DCE8E5' }}>
            {g.items.map((n, i) => {
              const [ink, tint, icon] = LOOK[n.type] || LOOK.info;
              const d = toDate(n.createdAt);
              return (
                <div key={n.id} className={leaving[n.id] ? 'sp-collapse' : ''} style={{ position: 'relative', display: 'flex', alignItems: 'flex-start', borderBottom: i === g.items.length - 1 ? 0 : '1px solid #EDF3F1' }}>
                  <button type="button" onClick={() => read(n)} aria-label={`${n.title}${n.read ? '' : ', unread. Mark as read'}`} style={{ flex: 1, minWidth: 0, display: 'flex', gap: 12, padding: '14px 8px', color: '#0A1F1C', textAlign: 'left' }}>
                    <span className="sp-ic" style={{ width: 42, height: 42, background: tint, color: ink }}><Ico d={icon} size={19} stroke={2.2} /></span>
                    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 14, fontWeight: n.read ? 500 : 700 }}>{n.title}</strong>
                        <span aria-hidden="true" style={{ flex: 'none', width: 8, height: 8, borderRadius: 999, background: '#0D9488', transform: `scale(${n.read ? 0 : 1})`, transition: 'transform .35s var(--sp-spring)' }} />
                      </span>
                      <span style={{ fontSize: 13, lineHeight: 1.45, color: n.read ? '#526663' : '#0A1F1C', overflowWrap: 'anywhere' }}>{n.message}</span>
                      <span style={{ fontSize: 11, color: '#526663' }}>{timeOf(d)}</span>
                    </span>
                  </button>
                  <button type="button" onClick={() => remove(n)} aria-label={`Delete notification: ${n.title}`} style={{ flex: 'none', margin: '10px 4px 0 0', width: 44, height: 44, borderRadius: 999, color: '#526663', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Ico d={P.close} size={15} stroke={2.4} />
                  </button>
                </div>
              );
            })}
          </section>
        </div>
      ))}

      {list.length === 0 && (
        <div className="sp-card sp-empty sp-rise" style={{ marginTop: 24 }}>
          <span className="sp-ic" style={{ width: 72, height: 72, background: '#E2F5F0', color: '#0F766E' }}><Ico d={P.bell} size={30} /></span>
          <strong style={{ fontSize: 17, fontWeight: 600 }}>You're all caught up</strong>
          <span style={{ fontSize: 13, lineHeight: 1.5, color: '#526663' }}>We'll tell you about bills due, budgets running low, recurring payments and goals you reach.</span>
        </div>
      )}

      <div className="sp-spacer" />
    </>
  );
}
