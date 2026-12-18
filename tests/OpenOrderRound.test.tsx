import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { OrderBuilderScreen } from '../src/screens/OrderBuilderScreen';
import { UIHost } from '../src/components/ui';
import type { MerchantSession } from '../src/api/cloudClient';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const waiter = { id: 'w', name: 'Sam', role: 'SERVER', plan: 'PRO', token: 't', mode: 'MULTI_STATION_BAR', settings: { business_type: 'staff', tables: [{ name: 'T1' }] } } as unknown as MerchantSession;
const button = (view: HTMLElement, text: string) => [...view.querySelectorAll('button')].find(b => b.textContent?.includes(text))!;

async function sendRound(openOrders: unknown[]) {
  const fetchMock = vi.fn(async (url: string) => {
    const json = url.endsWith('/tenant/menu-items') ? { items: [{ $id: 'cola', name: 'Cola', category: 'Drinks', price: 2 }] }
      : url.endsWith('/orders/active') ? { orders: openOrders }
      : { order: {} };
    return { ok: true, json: async () => json } as Response;
  });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const view = document.createElement('div');
  document.body.appendChild(view);
  await act(async () => { createRoot(view).render(<><UIHost /><OrderBuilderScreen session={waiter} onLock={vi.fn()} /></>); });
  await act(async () => { [...view.querySelectorAll<HTMLButtonElement>('button.glass-tablet')].find(tile => tile.textContent!.includes('Cola'))!.click(); });
  await act(async () => { button(view, 'Save').click(); });
  await act(async () => { button(view, 'Confirm').click(); });
  return { fetchMock, view };
}

describe('another round for a table', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    localStorage.setItem('merchantgo.lang', 'en');
  });

  it('adds the round to the table\'s open order, keeping its lines and add-ons', async () => {
    const { fetchMock, view } = await sendRound([{ id: 'o1', table: 'T1', waiter: 'Sam', items: ['Latte (Large) x1'], lines: [{ menu_item_id: 'latte', name: 'Latte', qty: 1, unit_price: 4, options: [{ group: 'Size', option: 'Large', price: 1 }] }] }]);
    const edit = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/orders/o1/lines'))!;
    expect(JSON.parse(String(edit[1]?.body)).lines).toEqual([
      { menu_item_id: 'latte', qty: 1, options: [{ group: 'Size', option: 'Large' }] },
      { menu_item_id: 'cola', qty: 1 },
    ]);
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/orders/create'))).toBe(false);
    expect(view.querySelector('[role="status"]')?.textContent).toContain('Added to the open order for T1. The shared station will now lock.');
  });

  it('opens a new order when the table has none', async () => {
    const { fetchMock } = await sendRound([{ id: 'o2', table: 'T7', items: ['Tea x1'] }]);
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/orders/create'))).toBe(true);
  });
});
