import { useState } from 'react';
import type { FormEvent } from 'react';
import { useI18n } from '../i18n';
import { COMMON_CURRENCIES, setCurrency } from '../money';
import { addLocalMenuItem, getLocalCatalog, setLocalBusinessName } from '../localPos';
import type { LocalMenuItem } from '../localPos';
import type { MerchantSession } from '../api/cloudClient';

const DONE_KEY = 'merchantgo.setup_done';
const EMPTY_ITEMS = [{ name: '', price: '' }, { name: '', price: '' }, { name: '', price: '' }];

interface Props {
  session: MerchantSession;
  onCatalogChange: (items: LocalMenuItem[]) => void;
}

// ds-allow-hardcode:start -- same inline values as the start screen fields; the Android app has no spacing tokens.
const fieldStyle = { padding: '12px', minHeight: '48px', borderRadius: '8px', border: '1px solid var(--border-glass)', background: 'var(--bg-input)', color: 'var(--text-main)' };

/** First run of an offline register: its currency and first menu items. Cloud restaurants set up in the web app. */
export function SetupWizard({ session, onCatalogChange }: Props) {
  const { t, lang } = useI18n();
  const [visible, setVisible] = useState(() => !localStorage.getItem(DONE_KEY));
  const [currency, setCode] = useState(() => localStorage.getItem('merchantgo.currency') || 'USD');
  const [business, setBusiness] = useState('');
  const [items, setItems] = useState(EMPTY_ITEMS);
  const [error, setError] = useState('');
  if (!visible || !session.offline || !['OWNER', 'ADMIN'].includes(session.role)) return null;

  const names = new Intl.DisplayNames([lang], { type: 'currency' });
  const setItem = (index: number, key: 'name' | 'price', value: string) =>
    setItems(current => current.map((item, i) => (i === index ? { ...item, [key]: value } : item)));
  const close = () => {
    localStorage.setItem(DONE_KEY, '1');
    setVisible(false);
    onCatalogChange(getLocalCatalog()); // re-renders the register in the new currency
  };

  const finish = (event: FormEvent) => {
    event.preventDefault();
    setError('');
    let pending = items.filter(item => item.name.trim() && item.price !== '');
    try {
      while (pending.length) {
        addLocalMenuItem(pending[0].name, t.setup.category, Number(pending[0].price));
        pending = pending.slice(1);
      }
    } catch (err) {
      // Keep only the items not saved yet, so a retry does not add any twice.
      setItems([...pending, ...EMPTY_ITEMS].slice(0, 3));
      setError(err instanceof Error ? err.message : String(err));
      return;
    }
    if (business.trim()) setLocalBusinessName(business);
    localStorage.setItem('merchantgo.currency', currency);
    setCurrency(currency);
    close();
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,.9)', overflowY: 'auto', padding: '24px' }}>
      <form role="dialog" aria-modal="true" aria-labelledby="setup-title" onSubmit={finish} className="glass-tablet" style={{ maxWidth: '520px', margin: '20px auto', padding: '28px', display: 'grid', gap: '16px' }}>
        <div>
          <h2 id="setup-title" style={{ margin: '0 0 6px' }}>{t.setup.title}</h2>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>{t.setup.intro}</p>
        </div>
        <label style={{ display: 'grid', gap: '6px' }}>{t.setup.businessName}
          <input value={business} maxLength={120} onChange={e => setBusiness(e.target.value)} style={fieldStyle} />
        </label>
        <label style={{ display: 'grid', gap: '6px' }}>{t.setup.currency}
          {/* ds-allow-native-select: the Android app has no custom select; the start screen uses native ones too */}
          <select value={currency} onChange={e => setCode(e.target.value)} style={fieldStyle}>
            {[...new Set([currency, ...COMMON_CURRENCIES])].map(code => <option key={code} value={code}>{code} · {names.of(code)}</option>)}
          </select>
        </label>
        <fieldset style={{ border: 'none', padding: 0, margin: 0, display: 'grid', gap: '8px' }}>
          <legend style={{ fontWeight: 700, marginBottom: '8px' }}>{t.setup.items}</legend>
          {items.map((item, index) => (
            <div key={index} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '8px' }}>
              <input aria-label={`${t.setup.itemName} ${index + 1}`} placeholder={t.setup.itemName} value={item.name} maxLength={120} onChange={e => setItem(index, 'name', e.target.value)} style={fieldStyle} />
              <input aria-label={`${t.setup.price} ${index + 1}`} placeholder={t.setup.price} type="number" inputMode="decimal" min="0" step="any" value={item.price} onChange={e => setItem(index, 'price', e.target.value)} style={fieldStyle} />
            </div>
          ))}
        </fieldset>
        {error && <p role="alert" style={{ margin: 0, color: 'var(--accent-error)' }}>{error}</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
          <button type="button" className="btn-secondary" onClick={close} style={{ padding: '12px 18px', minHeight: '48px' }}>{t.setup.skip}</button>
          <button type="submit" className="btn-staff" style={{ padding: '12px 18px', minHeight: '48px' }}>{t.setup.finish}</button>
        </div>
      </form>
    </div>
  );
}
// ds-allow-hardcode:end
