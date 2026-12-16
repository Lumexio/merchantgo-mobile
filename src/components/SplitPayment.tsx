import { useState } from 'react';
import type { FormEvent } from 'react';
import { useI18n } from '../i18n';
import { money } from '../money';

export interface PaymentPart {
  method: 'CASH' | 'CARD';
  amount: number;
  tip?: number;
}

interface Props {
  title: string;
  total: number;
  onPay: (payments: PaymentPart[]) => Promise<void>;
  onClose: () => void;
}

// ds-allow-hardcode:start -- same inline field values as the other Android dialogs; the app has no spacing tokens.
const field = { padding: '10px', minHeight: '48px', minWidth: 0, borderRadius: '8px', border: '1px solid var(--border-glass)', background: 'var(--bg-input)', color: 'var(--text-main)' };
const hidden = { position: 'absolute' as const, width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)' };
const cents = (value: string) => Math.round((Number(value) || 0) * 100);

/** Pays one cloud sale in parts, cash and card mixed. The parts must add up to the total; the server checks it again. */
export function SplitPayment({ title, total, onPay, onClose }: Props) {
  const { t } = useI18n();
  const [parts, setParts] = useState<{ method: 'CASH' | 'CARD'; amount: string; tip: string }[]>([
    { method: 'CASH', amount: '', tip: '' },
    { method: 'CARD', amount: '', tip: '' },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const totalCents = Math.round(total * 100);
  const left = (totalCents - parts.reduce((sum, part) => sum + cents(part.amount), 0)) / 100;
  const ready = left === 0 && parts.every(part => cents(part.amount) > 0);

  const setPart = (index: number, key: 'method' | 'amount' | 'tip', value: string) =>
    setParts(current => current.map((part, i) => (i === index ? { ...part, [key]: value } : part)));
  const splitEvenly = () => {
    const share = Math.floor(totalCents / parts.length);
    // The last part takes the leftover cents so the parts add up exactly.
    setParts(current => current.map((part, i) => ({ ...part, amount: ((i === current.length - 1 ? totalCents - share * (current.length - 1) : share) / 100).toFixed(2) })));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onPay(parts.map(part => ({ method: part.method, amount: cents(part.amount) / 100, ...(cents(part.tip) > 0 ? { tip: cents(part.tip) / 100 } : {}) })));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 350, background: 'rgba(0,0,0,.92)', overflowY: 'auto', padding: '24px' }}>
      <form role="dialog" aria-modal="true" aria-labelledby="split-title" onSubmit={submit} className="glass-tablet" style={{ maxWidth: '560px', margin: '20px auto', padding: '28px', display: 'grid', gap: '16px' }}>
        <h2 id="split-title" style={{ margin: 0 }}>{t.split.title} {title} · {money(total)}</h2>
        {parts.map((part, index) => (
          <fieldset key={index} style={{ border: 'none', padding: 0, margin: 0, display: 'grid', gridTemplateColumns: 'auto 1fr 1fr auto', gap: '8px', alignItems: 'center' }}>
            <legend style={hidden}>{t.split.part} {index + 1}</legend>
            <div role="radiogroup" aria-label={`${t.split.method} ${index + 1}`} style={{ display: 'flex', gap: '4px' }}>
              {([['CASH', t.split.cash], ['CARD', t.split.card]] as const).map(([method, label]) => (
                <button key={method} type="button" role="radio" aria-checked={part.method === method} onClick={() => setPart(index, 'method', method)} className={part.method === method ? 'btn-staff' : 'btn-secondary'} style={{ padding: '10px 12px', minHeight: '48px' }}>{label}</button>
              ))}
            </div>
            <input aria-label={`${t.split.amount} ${index + 1}`} placeholder={t.split.amount} type="number" inputMode="decimal" min="0" step="any" value={part.amount} onChange={e => setPart(index, 'amount', e.target.value)} style={field} />
            <input aria-label={`${t.split.tip} ${index + 1}`} placeholder={t.split.tip} type="number" inputMode="decimal" min="0" step="any" value={part.tip} onChange={e => setPart(index, 'tip', e.target.value)} style={field} />
            <button type="button" aria-label={`${t.split.remove} ${index + 1}`} disabled={parts.length <= 2} onClick={() => setParts(current => current.filter((_, i) => i !== index))} className="btn-secondary" style={{ padding: '10px 14px', minHeight: '48px', opacity: parts.length <= 2 ? 0.4 : 1 }}>×</button>
          </fieldset>
        ))}
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <button type="button" className="btn-secondary" disabled={parts.length >= 10} onClick={() => setParts(current => [...current, { method: 'CARD', amount: '', tip: '' }])} style={{ padding: '10px 14px', minHeight: '48px' }}>{t.split.addPart}</button>
          <button type="button" className="btn-secondary" onClick={splitEvenly} style={{ padding: '10px 14px', minHeight: '48px' }}>{t.split.evenly}</button>
        </div>
        <div aria-live="polite" style={{ fontWeight: 700, color: left === 0 ? 'var(--accent-success)' : 'var(--text-main)' }}>{t.split.left}: {money(left)}</div>
        {error && <p role="alert" style={{ margin: 0, color: 'var(--accent-error)' }}>{error}</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
          <button type="button" className="btn-secondary" onClick={onClose} style={{ padding: '12px 18px', minHeight: '48px' }}>{t.split.cancel}</button>
          <button type="submit" className="btn-staff" disabled={!ready || saving} style={{ padding: '12px 18px', minHeight: '48px', opacity: ready ? 1 : 0.5 }}>{t.split.pay}</button>
        </div>
      </form>
    </div>
  );
}
// ds-allow-hardcode:end
