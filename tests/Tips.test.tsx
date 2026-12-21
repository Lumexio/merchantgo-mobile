import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { OrderBuilderScreen } from '../src/screens/OrderBuilderScreen';
import { Receipt } from '../src/components/Receipt';
import { money } from '../src/money';
import type { MerchantSession } from '../src/api/cloudClient';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(element: React.ReactElement) {
  const view = document.createElement('div');
  document.body.appendChild(view);
  await act(async () => { createRoot(view).render(element); });
  return view;
}
const button = (view: HTMLElement, text: string) => [...view.querySelectorAll('button')].find(b => b.textContent?.includes(text))!;

describe('tips at payment', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    localStorage.setItem('merchantgo.lang', 'en');
    localStorage.setItem('merchantgo.setup_done', '1');
  });

  it('adds an optional tip to the cloud express payment and sends it apart from the sale', async () => {
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      const json = url.endsWith('/tenant/menu-items') ? { items: [{ $id: 'm1', name: 'Latte', category: 'Coffee', price: 20 }] }
        : url.endsWith('/orders/settle') ? { order: { ...JSON.parse(String(options?.body)), total: 20, payment_method: 'CARD' } }
        : { orders: [] };
      return { ok: true, json: async () => json } as Response;
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const session = { id: 'c', name: 'Cass', role: 'CASHIER', plan: 'PRO', token: 't', mode: 'SOLO_FOOD_TRUCK', settings: { business_type: 'solo' } } as unknown as MerchantSession;
    const view = await render(<OrderBuilderScreen session={session} onLock={vi.fn()} />);

    await act(async () => { [...view.querySelectorAll<HTMLButtonElement>('button.glass-tablet')].find(tile => tile.textContent!.includes('Latte'))!.click(); });
    await act(async () => { button(view, 'Save').click(); });
    await act(async () => { button(view, 'Pay & Settle').click(); });
    await act(async () => { button(view, '15%').click(); });
    expect(view.textContent).toContain(money(23));
    // Card uses the theme's action colours (4.5:1 or more in every theme, see Theme.test.ts), cash the success ones.
    const card = button(view, 'Manual Card');
    expect(card.className).toContain('btn-staff');
    expect(card.style.background).toBe('');
    expect(button(view, 'Confirm Cash').className).toContain('ui-success'); // .btn-staff.ui-success in index.css
    await act(async () => { button(view, 'Manual Card').click(); });

    const settle = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/orders/settle'))!;
    expect(JSON.parse(String(settle[1]?.body))).toMatchObject({ paymentMethod: 'CARD', tip: 3 });
    expect(view.querySelector('.receipt-print')!.textContent).toContain(`Total paid${money(23)}`);
  });

  it('prints the discount and the tip on the receipt', async () => {
    const order = { id: 'ord-abc123', items: ['Latte x2'], total: 36, tip: 4, discount: { amount: 4, reason: 'Regular' }, payment_method: 'CARD' };
    const view = await render(<Receipt order={order} onClose={vi.fn()} />);
    const receipt = view.querySelector('.receipt-print')!.textContent;
    expect(receipt).toContain(`Discount (Regular)-${money(4)}`);
    expect(receipt).toContain(`Tip${money(4)}`);
    expect(receipt).toContain(`Total paid${money(40)}`);
  });
});
