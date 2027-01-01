import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { OrderBuilderScreen } from '../src/screens/OrderBuilderScreen';
import { UIHost } from '../src/components/ui';
import type { MerchantSession } from '../src/api/cloudClient';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// stock_servings comes from StockMachine through the menu list: null when it tracks nothing for the item.
const menu = [
  { $id: 'm1', name: 'Burger', category: 'Food', price: 10, stock_servings: 1 },
  { $id: 'm2', name: 'Fries', category: 'Food', price: 4, stock_servings: 0 },
  { $id: 'm3', name: 'Water', category: 'Drinks', price: 2, stock_servings: null },
];
const button = (root: ParentNode, text: string) => [...root.querySelectorAll('button')].find(b => b.textContent?.includes(text))!;
const tile = (view: HTMLElement, name: string) => [...view.querySelectorAll<HTMLButtonElement>('button.glass-tablet')].find(b => b.textContent!.includes(name))!;

async function render() {
  globalThis.fetch = vi.fn(async (url: string) => {
    const json = url.endsWith('/tenant/menu-items') ? { items: menu } : { orders: [] };
    return { ok: true, json: async () => json } as Response;
  }) as unknown as typeof fetch;
  const session = { id: 'c', name: 'Cass', role: 'CASHIER', plan: 'PRO', token: 't', mode: 'SOLO_FOOD_TRUCK', settings: { business_type: 'solo' } } as unknown as MerchantSession;
  const view = document.createElement('div');
  document.body.appendChild(view);
  await act(async () => { createRoot(view).render(<><OrderBuilderScreen session={session} onLock={vi.fn()} /><UIHost /></>); });
  return view;
}

describe('StockMachine stock on the Android register', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    localStorage.setItem('merchantgo.lang', 'en');
    localStorage.setItem('merchantgo.setup_done', '1');
  });

  it('marks sold-out items and shows what the stock still covers', async () => {
    const view = await render();
    expect(tile(view, 'Fries').querySelector('[data-test="sold-out"]')!.textContent).toBe('Sold out');
    expect(tile(view, 'Burger').querySelector('[data-test="servings-left"]')!.textContent).toBe('1 left');
    expect(tile(view, 'Water').querySelector('[data-test="sold-out"], [data-test="servings-left"]')).toBeNull();
  });

  it('asks before selling a sold-out item, and opens it only when the cashier says so', async () => {
    const view = await render();
    await act(async () => { tile(view, 'Fries').click(); });
    expect(document.body.textContent).toContain('StockMachine has no stock left for Fries. Sell it anyway?');
    await act(async () => { button(document.body, 'Cancel').click(); });
    expect(button(view, 'Save')).toBeUndefined();

    await act(async () => { tile(view, 'Fries').click(); });
    await act(async () => { button(document.body, 'Sell anyway').click(); });
    await act(async () => { button(view, 'Save').click(); });
    expect(view.textContent).toContain('Fries');

    await act(async () => { tile(view, 'Burger').click(); }); // the last burger: no question
    expect(document.body.textContent).not.toContain('no stock left for Burger');
  });
});
