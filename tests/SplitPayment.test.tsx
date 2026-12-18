import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { OrderBuilderScreen } from '../src/screens/OrderBuilderScreen';
import { money } from '../src/money';
import type { MerchantSession } from '../src/api/cloudClient';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const button = (view: HTMLElement, text: string) => [...view.querySelectorAll('button')].find(b => b.textContent?.includes(text))!;
const session = { id: 'c', name: 'Cass', role: 'CASHIER', plan: 'PRO', token: 't', mode: 'SOLO_FOOD_TRUCK', settings: { business_type: 'solo' } } as unknown as MerchantSession;

describe('split payments at the express register', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    localStorage.setItem('merchantgo.lang', 'en');
    localStorage.setItem('merchantgo.setup_done', '1');
  });

  it('pays one sale part in cash and part by card, and lists both parts on the receipt', async () => {
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      const json = url.endsWith('/tenant/menu-items') ? { items: [{ $id: 'm1', name: 'Latte', category: 'Coffee', price: 20.01 }] }
        : url.endsWith('/orders/settle') ? { order: { ...JSON.parse(String(options?.body)), total: 20.01, payment_method: 'CARD' } }
        : { orders: [] };
      return { ok: true, json: async () => json } as Response;
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const view = document.createElement('div');
    document.body.appendChild(view);
    await act(async () => { createRoot(view).render(<OrderBuilderScreen session={session} onLock={vi.fn()} />); });

    await act(async () => { [...view.querySelectorAll<HTMLButtonElement>('button.glass-tablet')].find(tile => tile.textContent!.includes('Latte'))!.click(); });
    await act(async () => { button(view, 'Save').click(); });
    await act(async () => { button(view, 'Pay & Settle').click(); });
    await act(async () => { button(view, 'Split payment').click(); });
    expect(button(view, 'Record payments').disabled).toBe(true);
    await act(async () => { button(view, 'Split evenly').click(); });
    await act(async () => { button(view, 'Record payments').click(); });

    const settle = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/orders/settle'))!;
    const body = JSON.parse(String(settle[1]?.body));
    expect(body.payments).toEqual([{ method: 'CASH', amount: 10 }, { method: 'CARD', amount: 10.01 }]);
    expect(body.paymentMethod).toBeUndefined();
    const receipt = view.querySelector('.receipt-print')!.textContent;
    expect(receipt).toContain(`Paid by Cash${money(10)}`);
    expect(receipt).toContain(`Paid by Card${money(10.01)}`);
  });

});
