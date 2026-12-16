import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { BranchSwitcher } from '../src/components/BranchSwitcher';
import { BRANCH_KEY, fetchActiveOrders } from '../src/api/cloudClient';
import type { MerchantSession } from '../src/api/cloudClient';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const admin = (extra: Partial<MerchantSession> = {}) => ({
  id: 'a', name: 'Ada', role: 'ADMIN', plan: 'ENTERPRISE', token: 't', branch_id: 'branch_root',
  entitlements: { features: [], limits: { menuItems: 250, staff: 100, branches: 25 } }, ...extra,
}) as MerchantSession;
const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ branches: [{ branch_id: 'branch_root', name: 'Downtown' }, { branch_id: 'b2', name: 'Uptown' }], orders: [] }) }) as Response);

async function render(session: MerchantSession, onChange = vi.fn()) {
  const view = document.createElement('div');
  document.body.appendChild(view);
  await act(async () => { createRoot(view).render(<BranchSwitcher session={session} onChange={onChange} />); });
  return view;
}

describe('location switcher on Android', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    localStorage.setItem('merchantgo.lang', 'en');
    fetchMock.mockClear();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  it('lets a cloud admin pick a location, which later requests carry', async () => {
    const onChange = vi.fn();
    const picker = (await render(admin(), onChange)).querySelector<HTMLSelectElement>('select[aria-label="Location"]')!;
    expect([...picker.options].map(option => option.textContent)).toEqual(['Downtown', 'Uptown']);
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(picker, 'b2');
    await act(async () => { picker.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(localStorage.getItem(BRANCH_KEY)).toBe('b2');
    expect(onChange).toHaveBeenCalled();
    await fetchActiveOrders('t');
    expect((fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit])[1].headers).toMatchObject({ 'X-MerchantGo-Branch': 'b2' });
  });

  it('stays hidden offline, for waiters and on one-location plans', async () => {
    expect((await render(admin({ offline: true }))).querySelector('select')).toBeNull();
    expect((await render(admin({ role: 'SERVER' }))).querySelector('select')).toBeNull();
    expect((await render(admin({ entitlements: { features: [], limits: { menuItems: 100, staff: 3, branches: 1 } } }))).querySelector('select')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
