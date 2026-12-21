import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { SetupWizard } from '../src/components/SetupWizard';
import { createLocalAdmin, getLocalBusinessName, getLocalCatalog, isSoloBusiness } from '../src/localPos';
import type { MerchantSession } from '../src/api/cloudClient';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const change = (element: HTMLInputElement | HTMLSelectElement, value: string) => {
  const proto = element.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
};

async function render(session: MerchantSession, onCatalogChange = vi.fn()) {
  const view = document.createElement('div');
  document.body.appendChild(view);
  await act(async () => { createRoot(view).render(<SetupWizard session={session} onCatalogChange={onCatalogChange} />); });
  return view;
}

const button = (view: HTMLElement, text: string) => [...view.querySelectorAll('button')].find(b => b.textContent === text)!;

describe('offline register setup', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    localStorage.setItem('merchantgo.lang', 'en');
  });

  it('shows only to the owner of an offline register that has not been set up', async () => {
    const owner = await createLocalAdmin('Ana', '4731', 'SOLO_FOOD_TRUCK');
    expect((await render(owner)).querySelector('[role="dialog"]')).not.toBeNull();
    expect((await render({ ...owner, offline: false, token: 't' })).querySelector('[role="dialog"]')).toBeNull();
    localStorage.setItem('merchantgo.setup_done', '1');
    expect((await render(owner)).querySelector('[role="dialog"]')).toBeNull();
  });

  it('saves the currency and the first items, then closes', async () => {
    const owner = await createLocalAdmin('Ana', '4731', 'SOLO_FOOD_TRUCK');
    const onCatalogChange = vi.fn();
    const view = await render(owner, onCatalogChange);
    await act(async () => {
      change(view.querySelector<HTMLInputElement>('input:not([aria-label])')!, 'Tacos Ana');
      change(view.querySelector('select')!, 'MXN');
      change(view.querySelector<HTMLInputElement>('input[aria-label="Item name 1"]')!, 'Taco');
      change(view.querySelector<HTMLInputElement>('input[aria-label="Price 1"]')!, '25');
    });
    await act(async () => { button(view, 'Start selling').click(); });

    expect(getLocalCatalog()).toMatchObject([{ name: 'Taco', category: 'Menu', price: 25 }]);
    expect(localStorage.getItem('merchantgo.currency')).toBe('MXN');
    expect(getLocalBusinessName()).toBe('Tacos Ana');
    expect(onCatalogChange).toHaveBeenCalled();
    expect(view.querySelector('[role="dialog"]')).toBeNull();
  });

  it('skipping keeps the currency unset and adds nothing', async () => {
    const owner = await createLocalAdmin('Ana', '4731', 'SOLO_FOOD_TRUCK');
    const view = await render(owner);
    await act(async () => { button(view, 'Skip for now').click(); });
    expect(getLocalCatalog()).toEqual([]);
    expect(localStorage.getItem('merchantgo.currency')).toBeNull();
    expect(localStorage.getItem('merchantgo.setup_done')).toBe('1');
    expect(getLocalBusinessName()).toBe('');
  });

  it('never prints the old "My Business" placeholder as a business name', async () => {
    await createLocalAdmin('Ana', '4731', 'SOLO_FOOD_TRUCK');
    const key = Object.keys(localStorage).find(k => k.endsWith('config'))!;
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), businessName: 'My Business' }));
    expect(getLocalBusinessName()).toBe('');
  });
});

describe('solo counter', () => {
  it('follows the cloud business type, then the register mode', () => {
    expect(isSoloBusiness({ settings: { business_type: 'solo' }, mode: 'MULTI_STATION_BAR' })).toBe(true);
    expect(isSoloBusiness({ settings: { business_type: 'staff' }, mode: 'SOLO_FOOD_TRUCK' })).toBe(false);
    expect(isSoloBusiness({ mode: 'SOLO_FOOD_TRUCK' })).toBe(true);
    expect(isSoloBusiness({ mode: 'MULTI_STATION_BAR' })).toBe(false);
  });
});
