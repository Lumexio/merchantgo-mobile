import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { OrderBuilderScreen } from '../src/screens/OrderBuilderScreen';
import { money } from '../src/money';
import type { MerchantSession } from '../src/api/cloudClient';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const latte = {
  $id: 'm1', name: 'Latte', category: 'Coffee', price: 3,
  option_groups: [
    { name: 'Size', required: true, multiple: false, options: [{ name: 'Small', price: 0 }, { name: 'Large', price: 1 }] },
    { name: 'Extras', required: false, multiple: true, options: [{ name: 'Oat milk', price: 0.5 }] },
  ],
};
const button = (view: HTMLElement, text: string) => [...view.querySelectorAll('button')].find(b => b.textContent?.includes(text))!;
const choice = (view: HTMLElement, name: string) => [...view.querySelectorAll('label')].find(label => label.textContent?.startsWith(name))!.querySelector('input')!;

describe('menu add-ons on Android', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    localStorage.setItem('merchantgo.lang', 'en');
    localStorage.setItem('merchantgo.setup_done', '1');
  });

  it('asks for the required size, prices the line with its add-ons and sends the picks to the server', async () => {
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      const json = url.endsWith('/tenant/menu-items') ? { items: [latte] }
        : url.endsWith('/orders/settle') ? { order: { ...JSON.parse(String(options?.body)), total: 4.5, payment_method: 'CASH' } }
        : { orders: [] };
      return { ok: true, json: async () => json } as Response;
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const session = { id: 'c', name: 'Cass', role: 'CASHIER', plan: 'PRO', token: 't', mode: 'SOLO_FOOD_TRUCK', settings: { business_type: 'solo' } } as unknown as MerchantSession;
    const view = document.createElement('div');
    document.body.appendChild(view);
    await act(async () => { createRoot(view).render(<OrderBuilderScreen session={session} onLock={vi.fn()} />); });

    await act(async () => { [...view.querySelectorAll<HTMLButtonElement>('button.glass-tablet')].find(tile => tile.textContent!.includes('Latte'))!.click(); });
    expect(button(view, 'Save').disabled).toBe(true);
    await act(async () => { choice(view, 'Large').click(); });
    await act(async () => { choice(view, 'Oat milk').click(); });
    expect(view.textContent).toContain(money(4.5));
    await act(async () => { button(view, 'Save').click(); });
    expect(view.textContent).toContain('Latte (Large, Oat milk)');

    await act(async () => { button(view, 'Pay & Settle').click(); });
    await act(async () => { button(view, 'Confirm Cash').click(); });
    const settle = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/orders/settle'))!;
    expect(JSON.parse(String(settle[1]?.body)).lines).toEqual([{ menu_item_id: 'm1', qty: 1, options: [{ group: 'Size', option: 'Large' }, { group: 'Extras', option: 'Oat milk' }] }]);
  });
});
