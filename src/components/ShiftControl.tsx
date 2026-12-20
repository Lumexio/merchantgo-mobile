import { format, useI18n } from '../i18n';
import { money } from '../money';
import { useState } from 'react';
import { Clock3, LogOut, UserCheck } from 'lucide-react';
import { addLocalStaff, closeLocalShift, getLocalMode, getLocalShift, startLocalShift, getLocalShiftStats, listSettledLocalOrders, refundLocalOrder } from '../localPos';
import type { LocalShift } from '../localPos';
import { Dialog, ask, askText, notify } from './ui';

interface ShiftControlProps {
  offline?: boolean;
  onLock: () => void;
  onShiftChange: (shift: LocalShift | null) => void;
}

export function ShiftControl({ offline, onLock, onShiftChange }: ShiftControlProps) {
  const { t, lang } = useI18n();
  const [shift, setShift] = useState<LocalShift | null>(() => getLocalShift());
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  if (!offline) return null;

  const start = async () => {
    try {
      const next = await startLocalShift(pin);
      setShift(next);
      onShiftChange(next);
      setPin('');
      setError('');
      setOpen(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t.shift.startFailed);
    }
  };

  const close = () => {
    try {
      const report = closeLocalShift();
      notify(format(t.shift.zSummary, { id: report.id, count: report.orderCount, gross: money(report.grossRevenue) }), 'success');
      setShift(null);
      onShiftChange(null);
      setOpen(false);
      onLock();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t.shift.closeFailed);
    }
  };

  const addCrew = async () => {
    const name = await askText(t.shift.crewName);
    if (!name) return;
    const crewPin = await askText(t.shift.crewPin, { inputMode: 'numeric' });
    if (!crewPin) return;
    try {
      await addLocalStaff(name, crewPin);
      notify(format(t.shift.crewAdded, { name }), 'success');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t.shift.crewFailed);
    }
  };

  return (
    <>
      <button onClick={() => setOpen(true)} className="btn-secondary" style={{ padding: '10px 14px', color: shift ? 'var(--accent-success)' : 'var(--accent-warning)' }}>
        {shift ? <UserCheck size={16} /> : <Clock3 size={16} />}
        {shift ? format(t.shift.button, { name: shift.staffName }) : t.shift.start}
      </button>
      {open && (
        <Dialog onClose={() => setOpen(false)} aria-label={shift ? t.shift.active : t.shift.start} className="glass-tablet" style={{ width: '100%', maxWidth: '420px', padding: '32px' }}>
            <h2 style={{ marginBottom: '8px' }}>{shift ? t.shift.active : t.shift.start}</h2>
            <p style={{ color: 'var(--text-muted)', marginBottom: '20px' }}>
              {shift ? format(t.shift.started, { time: new Date(shift.openedAt).toLocaleString(lang) }) : t.shift.enterPin}
            </p>
            {!shift && (
              <input
                autoFocus
                type="password"
                inputMode="numeric"
                value={pin}
                onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 8))}
                onKeyDown={event => event.key === 'Enter' && start()}
                placeholder={t.shift.pin}
                aria-label={t.shift.pin}
                style={{ width: '100%', padding: '14px', borderRadius: 0, background: 'var(--bg-input)', border: '1px solid var(--border-glass)', color: 'var(--text-main)', marginBottom: '12px' }}
              />
            )}
            {shift && (
              <div style={{ marginBottom: '20px', background: 'var(--bg-input)', padding: '16px', borderRadius: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <span>{t.shift.totalSales}</span>
                  <span style={{ color: 'var(--accent-success)', fontWeight: 'bold' }}>{money(getLocalShiftStats().totalSales)}</span>
                </div>
                <div style={{ maxHeight: '180px', overflowY: 'auto' }}>
                  {listSettledLocalOrders().reverse().map(order => (
                    <div key={order.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderTop: '1px solid var(--border-glass)', opacity: order.status === 'REFUNDED' ? 0.5 : 1 }}>
                      <div>
                        <div>{order.table}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{t.methods[order.paymentMethod as 'CASH' | 'CARD'] || order.paymentMethod}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ textDecoration: order.status === 'REFUNDED' ? 'line-through' : 'none' }}>{money(order.total)}</span>
                        {order.status !== 'REFUNDED' && (
                          <button onClick={async () => { if (await ask(t.shift.voidConfirm, { danger: true })) { refundLocalOrder(order.id); setOpen(false); setTimeout(() => setOpen(true), 10); } }} className="btn-secondary" style={{ padding: '4px 8px', fontSize: '0.7rem', color: 'var(--accent-error)' }}>{t.shift.void}</button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {error && <p style={{ color: 'var(--accent-error)', marginBottom: '12px' }}>{error}</p>}
            <div style={{ display: 'flex', gap: '10px' }}>
              <button onClick={() => { setOpen(false); setError(''); }} className="btn-secondary" style={{ flex: 1, padding: '12px' }}>{t.shift.cancel}</button>
              {shift ? (
                <button onClick={close} className="btn-secondary" style={{ flex: 2, padding: '12px', color: 'var(--accent-error)' }}>
                  <LogOut size={16} /> {t.shift.end}
                </button>
              ) : (
                <button onClick={start} className="btn-staff" style={{ flex: 2, padding: '12px' }}>{t.shift.startButton}</button>
              )}
            </div>
            {getLocalMode() === 'MULTI_STATION_BAR' && (
              <button onClick={addCrew} className="btn-secondary" style={{ width: '100%', padding: '10px', marginTop: '10px' }}>
                {t.shift.addCrew}
              </button>
            )}
        </Dialog>
      )}
    </>
  );
}
