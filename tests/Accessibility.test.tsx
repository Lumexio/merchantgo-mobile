import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { readFileSync, readdirSync } from 'node:fs';
import { createRoot } from 'react-dom/client';
import { OrderBuilderScreen } from '../src/screens/OrderBuilderScreen';
import { PinKeypad } from '../src/components/PinKeypad';
import { I18nProvider } from '../src/i18n';
import type { MerchantSession } from '../src/api/cloudClient';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(element: React.ReactElement) {
  const view = document.createElement('div');
  document.body.appendChild(view);
  await act(async () => { createRoot(view).render(element); });
  return view;
}
const button = (view: HTMLElement, text: string) => [...view.querySelectorAll('button')].find(b => b.textContent?.includes(text))!;

describe('Android accessibility (coherence step 17)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    localStorage.setItem('merchantgo.mobile.lang', 'en');
    localStorage.setItem('merchantgo.setup_done', '1');
  });

  it('adds items from named buttons and names the cart quantity controls', async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ items: [{ $id: 'm1', name: 'Latte', category: 'Coffee', price: 20 }], orders: [] }) }) as Response) as unknown as typeof fetch;
    const session = { id: 'c', name: 'Cass', role: 'CASHIER', plan: 'PRO', token: 't', mode: 'SOLO_FOOD_TRUCK', settings: { business_type: 'solo' } } as unknown as MerchantSession;
    const view = await render(<OrderBuilderScreen session={session} onLock={vi.fn()} />);

    const tile = [...view.querySelectorAll<HTMLButtonElement>('button.glass-tablet')].find(b => b.textContent!.includes('Latte'))!;
    expect(tile.type).toBe('button');
    expect(tile.textContent).not.toContain('#m1'); // no internal ids in the name
    expect(view.querySelector('main h1')!.textContent).toBe('Order');
    await act(async () => { tile.click(); });
    await act(async () => { button(view, 'Save').click(); });

    const add = view.querySelector<HTMLButtonElement>('button[aria-label="Add one Latte"]')!;
    expect(view.querySelector('button[aria-label="Remove one Latte"]')).not.toBeNull();
    await act(async () => { add.click(); });
    expect(view.textContent).toContain('Items: 2');
  });

  it('reads out PIN progress, which the dots only show', async () => {
    const view = await render(<PinKeypad onAuthenticate={vi.fn()} />);
    expect(view.querySelector('input')!.labels![0].textContent).toBe('Station code');
    await act(async () => { button(view, '7').click(); });
    await act(async () => { button(view, '3').click(); });
    expect(view.querySelector('[role="status"]')!.textContent).toBe('2 of 4 digits');
  });

  it('tells screen readers the chosen language and keeps emoji out of labels', async () => {
    localStorage.setItem('merchantgo.mobile.lang', 'fr');
    await render(<I18nProvider><span /></I18nProvider>);
    expect(document.documentElement.lang).toBe('fr');
    for (const file of readdirSync('src/locales')) {
      expect(readFileSync(`src/locales/${file}`, 'utf8'), file).not.toMatch(/[\u{2600}-\u{27BF}\u{1F300}-\u{1FAFF}]/u);
    }
  });
});
