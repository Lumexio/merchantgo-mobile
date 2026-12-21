import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { PinKeypad } from '../src/components/PinKeypad';
import { shownName } from '../src/names';
import { createLocalAdmin } from '../src/localPos';
import es from '../src/locales/es';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(element: React.ReactElement) {
  const view = document.createElement('div');
  document.body.appendChild(view);
  await act(async () => { createRoot(view).render(element); });
  return view;
}

describe('Android copy (UI review 15 to 22)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    localStorage.setItem('merchantgo.mobile.lang', 'en');
  });

  it('says PINs are checked on the device only on an offline register', async () => {
    const cloud = await render(<PinKeypad onAuthenticate={vi.fn()} />);
    expect(cloud.textContent).not.toContain('checked on this device');

    document.body.innerHTML = '';
    await createLocalAdmin('Owner', '5826', 'SOLO_FOOD_TRUCK');
    const offline = await render(<PinKeypad onAuthenticate={vi.fn()} />);
    expect(offline.textContent).toContain('checked on this device');
  });

  it('shows names the server stores in English in the app language, and keeps names the owner chose', () => {
    expect(shownName('Express Counter', es)).toBe('Mostrador');
    expect(shownName('Main', es)).toBe('Sucursal principal');
    expect(shownName('Terraza', es)).toBe('Terraza');
    expect(shownName(undefined, es)).toBe('');
  });
});
