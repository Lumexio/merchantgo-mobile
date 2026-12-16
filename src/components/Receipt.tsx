import { Capacitor, registerPlugin } from '@capacitor/core';
import { useI18n } from '../i18n';
import { money } from '../money';

export interface ReceiptOrder {
  id: string;
  items: unknown[];
  total: number;
  tax?: number;
  tax_rate?: number;
  tip?: number;
  discount?: { amount: number; reason: string };
  payments?: { method: string; amount: number; tip?: number }[];
  payment_method?: string;
  settled_at?: string;
}

interface ReceiptSettings {
  business_name?: string;
  address?: string;
  prices_include_tax?: boolean;
}

// Android's WebView ignores window.print(); MainActivity's Printer plugin opens the system print dialog (printers and Save as PDF).
const Printer = registerPlugin<{ print(options: { name: string }): Promise<void> }>('Printer');
const printReceipt = () => (Capacitor.isNativePlatform() ? Printer.print({ name: 'MerchantGo receipt' }) : Promise.resolve(window.print()));

// ds-allow-hardcode:start -- a receipt is paper: black on white in every theme so it prints and saves as PDF legibly.
const paper = { background: '#fff', color: '#000', padding: '24px', borderRadius: '8px', fontFamily: 'monospace', fontSize: '1rem', lineHeight: 1.5 };
const row = { display: 'flex', justifyContent: 'space-between', gap: '12px' };
const rule = { border: 'none', borderTop: '1px dashed #000', margin: '12px 0' };

/** A customer receipt for one settled order, printed or saved as PDF through the system print dialog. */
export function Receipt({ order, settings, onClose }: { order: ReceiptOrder; settings?: ReceiptSettings; onClose: () => void }) {
  const { t } = useI18n();
  const tax = Number(order.tax) || 0;
  const tip = Number(order.tip) || 0;
  const discount = Number(order.discount?.amount) || 0;
  const total = Number(order.total) || 0;
  const addedOnTop = settings?.prices_include_tax === false;
  const method = ({ CASH: t.receipt.cash, CARD: t.receipt.card } as Record<string, string>)[order.payment_method || ''] || order.payment_method;
  const rate = order.tax_rate ? ` ${order.tax_rate}%` : '';

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,.9)', overflowY: 'auto', padding: '24px' }}>
      <div role="dialog" aria-modal="true" aria-label={t.receipt.title} style={{ maxWidth: '420px', margin: '20px auto', display: 'grid', gap: '16px' }}>
        <div className="receipt-print" style={paper}>
          {settings?.business_name && <strong style={{ display: 'block', textAlign: 'center', fontSize: '1.15rem' }}>{settings.business_name}</strong>}
          {settings?.address && <div style={{ textAlign: 'center' }}>{settings.address}</div>}
          <div style={{ textAlign: 'center' }}>{t.receipt.order} #{String(order.id).slice(-6)}</div>
          {order.settled_at && <div style={{ textAlign: 'center' }}>{new Date(order.settled_at).toLocaleString()}</div>}
          <hr style={rule} />
          {order.items.map((item, i) => <div key={i}>{String(item)}</div>)}
          <hr style={rule} />
          {discount > 0 && <div style={row}><span>{t.receipt.discount} ({order.discount?.reason})</span><span>-{money(discount)}</span></div>}
          {tax > 0 && addedOnTop && <div style={row}><span>{t.receipt.subtotal}</span><span>{money(total - tax)}</span></div>}
          {tax > 0 && addedOnTop && <div style={row}><span>{t.receipt.tax}{rate}</span><span>{money(tax)}</span></div>}
          <div style={{ ...row, fontWeight: 700, fontSize: '1.1rem' }}><span>{t.receipt.total}</span><span>{money(total)}</span></div>
          {tax > 0 && !addedOnTop && <div style={row}><span>{t.receipt.taxIncluded}{rate}</span><span>{money(tax)}</span></div>}
          {tip > 0 && <div style={row}><span>{t.receipt.tip}</span><span>{money(tip)}</span></div>}
          {tip > 0 && <div style={{ ...row, fontWeight: 700 }}><span>{t.receipt.totalPaid}</span><span>{money(total + tip)}</span></div>}
          {order.payments?.length
            ? order.payments.map((part, i) => (
              <div key={i} style={row}><span>{t.receipt.paidBy} {part.method === 'CASH' ? t.receipt.cash : t.receipt.card}</span><span>{money(part.amount + (part.tip || 0))}</span></div>
            ))
            : <div style={row}><span>{t.receipt.paidBy}</span><span>{method}</span></div>}
          <hr style={rule} />
          <div style={{ textAlign: 'center' }}>{t.receipt.thanks}</div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
          <button type="button" className="btn-secondary" onClick={onClose} style={{ padding: '12px 18px', minHeight: '48px' }}>{t.receipt.close}</button>
          <button type="button" className="btn-staff" onClick={() => { printReceipt().catch(() => null); }} style={{ padding: '12px 18px', minHeight: '48px' }}>{t.receipt.print}</button>
        </div>
      </div>
    </div>
  );
}
// ds-allow-hardcode:end
