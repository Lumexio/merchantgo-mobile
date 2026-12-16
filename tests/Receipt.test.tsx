import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Receipt } from '../src/components/Receipt';
import { money } from '../src/money';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const order = { id: 'order-abc123', items: ['Taco x2', 'Agua x1'], total: 11.6, tax: 1.6, tax_rate: 16, payment_method: 'CARD', settled_at: '2026-12-15T15:00:00Z' };

async function render(settings: { business_name?: string; address?: string; prices_include_tax?: boolean }, onClose = vi.fn()) {
  const view = document.createElement('div');
  document.body.appendChild(view);
  await act(async () => { createRoot(view).render(<Receipt order={order} settings={settings} onClose={onClose} />); });
  return view;
}

const button = (view: HTMLElement, text: string) => [...view.querySelectorAll('button')].find(b => b.textContent === text)!;

describe('customer receipt', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.setItem('merchantgo.lang', 'en');
  });

  it('shows business, order number, items, tax, total and payment, and prints', async () => {
    const onClose = vi.fn();
    const view = await render({ business_name: 'Tacos Ana', address: 'Calle 5', prices_include_tax: false }, onClose);
    const receipt = view.querySelector('.receipt-print')!.textContent;
    for (const text of ['Tacos Ana', 'Calle 5', 'Order #abc123', 'Taco x2', 'Agua x1', `Subtotal${money(10)}`, `Tax 16%${money(1.6)}`, `Total${money(11.6)}`, 'Paid byCard']) {
      expect(receipt).toContain(text);
    }
    window.print = vi.fn();
    await act(async () => { button(view, 'Print or save PDF').click(); });
    expect(window.print).toHaveBeenCalled();
    await act(async () => { button(view, 'Next customer').click(); });
    expect(onClose).toHaveBeenCalled();
  });

  it('shows included tax under the total when menu prices include it', async () => {
    const view = await render({ prices_include_tax: true });
    const receipt = view.querySelector('.receipt-print')!.textContent;
    expect(receipt).not.toContain('Subtotal');
    expect(receipt).toContain(`Includes tax 16%${money(1.6)}`);
  });
});
