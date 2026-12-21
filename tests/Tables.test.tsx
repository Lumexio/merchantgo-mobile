import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { createRoot } from 'react-dom/client';
import { OrderBuilderScreen } from '../src/screens/OrderBuilderScreen';
import type { MerchantSession } from '../src/api/cloudClient';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const waiter = (tables?: { name: string; area?: string }[]) => ({
  id: 'w', name: 'Sam', role: 'SERVER', plan: 'PRO', token: 't', mode: 'MULTI_STATION_BAR', settings: { business_type: 'staff', tables },
}) as unknown as MerchantSession;

async function render(session: MerchantSession) {
  globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ items: [], orders: [] }) })) as unknown as typeof fetch;
  const view = document.createElement('div');
  document.body.appendChild(view);
  await act(async () => { createRoot(view).render(<OrderBuilderScreen session={session} onLock={vi.fn()} />); });
  return view;
}
const tablePicker = (view: HTMLElement) => view.querySelector<HTMLSelectElement>('select[aria-label="Table"]')!;

describe('restaurant tables', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    localStorage.setItem('merchantgo.lang', 'en');
  });

  it('lists the restaurant\'s own tables, grouped by area, instead of demo names', async () => {
    const view = await render(waiter([{ name: 'T1', area: 'Patio' }, { name: 'T2', area: 'Patio' }, { name: 'Bar 1', area: 'Bar' }]));
    const picker = tablePicker(view);
    expect(picker.value).toBe('T1');
    expect([...picker.querySelectorAll('optgroup')].map(group => group.label)).toEqual(['Patio', 'Bar']);
    expect([...picker.options].map(option => option.value)).toEqual(['T1', 'T2', 'Bar 1']);
    expect(view.textContent).not.toContain('VIP Lounge');
    // UI review 05: the active "Table Service" toggle had light text on green (2.48:1). It now uses the action pair,
    // which Theme.test.ts holds to 4.5:1 or more in every theme.
    const toggle = [...view.querySelectorAll('button')].find(b => b.textContent?.includes('Table'))!;
    expect(toggle.className).toBe('ui-tab');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(readFileSync('src/index.css', 'utf8')).toMatch(/\.ui-tab\[aria-pressed='true'\]\s*\{\s*background:\s*var\(--action\);\s*color:\s*var\(--on-action\)/);
  });

  it('starts in express mode and points to the web app when no tables are set', async () => {
    const view = await render(waiter());
    expect(view.textContent).toContain('No tables yet. Add them in the web app under Settings.');
    const tableButton = [...view.querySelectorAll('button')].find(button => button.textContent?.includes('Table'))!;
    expect(tableButton.disabled).toBe(true);
    expect(tablePicker(view).value).toContain('Express Counter');
  });
});
