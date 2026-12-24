import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { UIHost } from '../src/components/ui';
import { money } from '../src/money';
import { addLocalStaff, authenticateLocalPin, createLocalAdmin, startLocalShift } from '../src/localPos';
import type { MerchantSession } from '../src/api/cloudClient';

// A Point terminal is linked and approves every card as charge ch-1.
const payByCard = vi.fn(async () => ({ ok: true, terminalChargeId: 'ch-1' }));
vi.mock('../src/components/TerminalPayment', async (actual) => ({
  ...(await actual<typeof import('../src/components/TerminalPayment')>()),
  usesTerminal: () => true,
  payByCard: (...args: unknown[]) => payByCard(...(args as [])),
  payCardParts: (...args: unknown[]) => payCardParts(...(args as [never])),
}));
// Split card parts: the terminal approves the card part as ch-2, unless an earlier charge is handed back for reuse.
const payCardParts = vi.fn(async ({ payments, approved = [] }: { payments: Array<{ method: string; amount: number }>; approved?: Array<{ id: string; amount: number }> }) => {
  const id = approved[0]?.id ?? 'ch-2';
  return { payments: payments.map(part => (part.method === 'CARD' ? { ...part, terminal_charge_id: id } : part)), charges: [{ id, amount: 10 }] };
});
const { OrderBuilderScreen, CART_BACKUP_KEY } = await import('../src/screens/OrderBuilderScreen');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const CONFIG_KEY = 'merchantgo.mobile.local.config';
const button = (view: HTMLElement, text: string) => [...view.querySelectorAll('button')].find(b => b.textContent?.includes(text))!;
const session = (id: string) => ({ id, name: id, role: 'CASHIER', plan: 'PRO', token: 't', mode: 'SOLO_FOOD_TRUCK', settings: { business_type: 'solo' } }) as unknown as MerchantSession;

async function render(element: React.ReactElement) {
  const view = document.createElement('div');
  document.body.appendChild(view);
  await act(async () => { createRoot(view).render(<><UIHost />{element}</>); });
  return view;
}

beforeEach(() => {
  document.body.innerHTML = '';
  localStorage.clear();
  localStorage.setItem('merchantgo.lang', 'en');
  localStorage.setItem('merchantgo.setup_done', '1');
  payByCard.mockClear();
  payCardParts.mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe('local PINs', () => {
  it('stores a salted slow hash, never the plain SHA-256 of the PIN', async () => {
    await createLocalAdmin('Ana', '4731');
    const config = JSON.parse(localStorage.getItem(CONFIG_KEY)!);
    expect(config.pinSalt).toMatch(/^[0-9a-f]{32}$/);
    expect(config.staff[0].pinHash).toMatch(/^pbkdf2\$[0-9a-f]{64}$/);
    await expect(authenticateLocalPin('4731')).resolves.toMatchObject({ name: 'Ana' });
  });

  it('refuses PINs people guess first', async () => {
    for (const pin of ['1111', '0000', '1234', '9876', '1987', '2024']) {
      await expect(createLocalAdmin('Ana', pin)).rejects.toThrow('harder to guess');
    }
  });

  it('keeps counting wrong PINs when a right one is refused because another shift is open', async () => {
    await createLocalAdmin('Ana', '4731', 'MULTI_STATION_BAR');
    await addLocalStaff('Lu', '5826');
    await startLocalShift('4731');
    for (let i = 0; i < 4; i++) await expect(authenticateLocalPin('9999')).rejects.toThrow('Invalid local staff PIN');
    await expect(authenticateLocalPin('5826')).rejects.toThrow('close');
    await expect(authenticateLocalPin('9999')).rejects.toThrow('Invalid local staff PIN');
    await expect(authenticateLocalPin('4731')).rejects.toThrow('Try again in 30 seconds');
  });

  it('signs in with an old PIN even when the hash upgrade cannot be saved', async () => {
    await createLocalAdmin('Ana', '4731');
    const config = JSON.parse(localStorage.getItem(CONFIG_KEY)!);
    config.staff[0].pinHash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('4731'))), b => b.toString(16).padStart(2, '0')).join('');
    delete config.pinSalt;
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === CONFIG_KEY) throw new DOMException('Storage is full', 'QuotaExceededError');
      return setItem.call(this, key, value);
    });
    await expect(authenticateLocalPin('4731')).resolves.toMatchObject({ name: 'Ana' });
  });

  it('accepts a PIN saved by an older version and upgrades its hash', async () => {
    await createLocalAdmin('Ana', '4731');
    const config = JSON.parse(localStorage.getItem(CONFIG_KEY)!);
    const legacy = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('4731'))), b => b.toString(16).padStart(2, '0')).join('');
    delete config.pinSalt;
    config.staff[0].pinHash = legacy;
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));

    await expect(authenticateLocalPin('4731')).resolves.toMatchObject({ name: 'Ana' });
    const upgraded = JSON.parse(localStorage.getItem(CONFIG_KEY)!);
    expect(upgraded.staff[0].pinHash).toMatch(/^pbkdf2\$/);
    expect(upgraded.pinSalt).toBeTruthy();
    await expect(authenticateLocalPin('4731')).resolves.toMatchObject({ name: 'Ana' });
  });

  it('locks the keypad after 5 wrong PINs, even for the right one, until the wait ends', async () => {
    await createLocalAdmin('Ana', '4731');
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    for (let i = 0; i < 5; i++) await expect(authenticateLocalPin('9999')).rejects.toThrow('Invalid local staff PIN');
    await expect(authenticateLocalPin('4731')).rejects.toThrow('Try again in 30 seconds');

    vi.spyOn(Date, 'now').mockReturnValue(now + 30_001);
    await expect(authenticateLocalPin('9999')).rejects.toThrow('Invalid local staff PIN');
    // The 6th miss doubles the wait.
    await expect(authenticateLocalPin('4731')).rejects.toThrow('Try again in 60 seconds');

    vi.spyOn(Date, 'now').mockReturnValue(now + 30_001 + 60_001);
    await expect(authenticateLocalPin('4731')).resolves.toMatchObject({ name: 'Ana' });
    expect(localStorage.getItem('merchantgo.mobile.local.pin-lock')).toBeNull();
  });
});

describe('order screen after review', () => {
  const menu = (settle: (body: Record<string, unknown>) => Response) => vi.fn(async (url: string, options?: RequestInit) => {
    if (String(url).endsWith('/orders/settle')) return settle(JSON.parse(String(options?.body)));
    const json = String(url).endsWith('/tenant/menu-items') ? { items: [{ $id: 'm1', name: 'Latte', category: 'Coffee', price: 20 }] } : { orders: [] };
    return { ok: true, json: async () => json } as Response;
  });

  it('keeps each staff member\'s cart apart and drops the old shared one', async () => {
    globalThis.fetch = menu(() => ({ ok: true, json: async () => ({}) }) as Response) as unknown as typeof fetch;
    localStorage.setItem(CART_BACKUP_KEY, JSON.stringify([{ name: 'Old shared' }]));
    localStorage.setItem(`${CART_BACKUP_KEY}:ana:`, JSON.stringify([{ name: 'Ana item', price: 5, quantity: 1 }]));
    // Ana's cart from another location is never restored here.
    localStorage.setItem(`${CART_BACKUP_KEY}:ben:uptown`, JSON.stringify([{ name: 'Uptown item', price: 5, quantity: 1 }]));

    await render(<OrderBuilderScreen session={session('ben')} onLock={vi.fn()} />);

    expect(localStorage.getItem(CART_BACKUP_KEY)).toBeNull();
    expect(JSON.parse(localStorage.getItem(`${CART_BACKUP_KEY}:ben:`)!)).toEqual([]);
    expect(JSON.parse(localStorage.getItem(`${CART_BACKUP_KEY}:ana:`)!)).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(`${CART_BACKUP_KEY}:ben:uptown`)!)).toHaveLength(1);
  });

  it('says the card was charged when the sale is refused, and the retry reuses that charge', async () => {
    let refuse = true;
    const fetchMock = menu(body => (refuse
      ? { ok: false, status: 409, json: async () => ({ message: 'Prices changed.' }) }
      : { ok: true, json: async () => ({ order: { ...body, total: 20, payment_method: 'CARD' } }) }) as Response);
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const view = await render(<OrderBuilderScreen session={session('cass')} onLock={vi.fn()} />);

    await act(async () => { [...view.querySelectorAll<HTMLButtonElement>('button.glass-tablet')].find(tile => tile.textContent!.includes('Latte'))!.click(); });
    await act(async () => { button(view, 'Save').click(); });
    await act(async () => { button(view, 'Pay & Settle').click(); });
    await act(async () => { button(view, 'Manual Card').click(); });

    expect(document.body.textContent).toContain(`Prices changed. Already charged on the terminal: ${money(20)}.`);
    expect(view.querySelector('.receipt-print')).toBeNull();

    refuse = false;
    await act(async () => { button(view, 'Manual Card').click(); });
    expect(payByCard).toHaveBeenCalledTimes(1);
    const settles = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/orders/settle'));
    expect(settles.map(([, options]) => JSON.parse(String(options?.body)).terminalChargeId)).toEqual(['ch-1', 'ch-1']);
    // The retry is the same sale, so the server records it once.
    const [first, second] = settles.map(([, options]) => JSON.parse(String(options?.body)).id);
    expect(second).toBe(first);
    expect(view.querySelector('.receipt-print')).not.toBeNull();
  });

  it('never pays a different cart with the same total using an earlier approved charge', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).endsWith('/orders/settle')) return { ok: false, status: 409, json: async () => ({ message: 'Prices changed.' }) } as Response;
      const json = String(url).endsWith('/tenant/menu-items')
        ? { items: [{ $id: 'm1', name: 'Latte', category: 'Coffee', price: 20 }, { $id: 'm2', name: 'Mocha', category: 'Coffee', price: 20 }] }
        : { orders: [] };
      return { ok: true, json: async () => json } as Response;
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const view = await render(<OrderBuilderScreen session={session('cass')} onLock={vi.fn()} />);
    const add = async (name: string) => {
      await act(async () => { [...view.querySelectorAll<HTMLButtonElement>('button.glass-tablet')].find(tile => tile.textContent!.includes(name))!.click(); });
      await act(async () => { button(view, 'Save').click(); });
    };

    await add('Latte');
    await act(async () => { button(view, 'Pay & Settle').click(); });
    await act(async () => { button(view, 'Manual Card').click(); });
    expect(payByCard).toHaveBeenCalledTimes(1);

    // The cashier gives up on that sale and rings up a different item at the same price.
    await act(async () => { view.querySelector<HTMLButtonElement>('button[aria-label="Remove one Latte"]')!.click(); });
    await add('Mocha');
    await act(async () => { button(view, 'Manual Card').click(); });
    expect(payByCard).toHaveBeenCalledTimes(2);
  });

  it('hands the approved split card back on retry, so it is reused and not charged twice', async () => {
    let refuse = true;
    const fetchMock = menu(body => (refuse
      ? { ok: false, status: 409, json: async () => ({ message: 'Prices changed.' }) }
      : { ok: true, json: async () => ({ order: { ...body, total: 20 } }) }) as Response);
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const view = await render(<OrderBuilderScreen session={session('cass')} onLock={vi.fn()} />);

    await act(async () => { [...view.querySelectorAll<HTMLButtonElement>('button.glass-tablet')].find(tile => tile.textContent!.includes('Latte'))!.click(); });
    await act(async () => { button(view, 'Save').click(); });
    await act(async () => { button(view, 'Pay & Settle').click(); });
    await act(async () => { button(view, 'Split payment').click(); });
    await act(async () => { button(view, 'Split evenly').click(); });
    await act(async () => { button(view, 'Record payments').click(); });
    expect(document.body.textContent).toContain(`Prices changed. Already charged on the terminal: ${money(10)}.`);

    refuse = false;
    await act(async () => { button(view, 'Record payments').click(); });
    expect(payCardParts.mock.calls[1][0].approved).toEqual([{ id: 'ch-2', amount: 10 }]);
    const settles = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/orders/settle'));
    expect(settles.map(([, options]) => JSON.parse(String(options?.body)).payments[1].terminal_charge_id)).toEqual(['ch-2', 'ch-2']);
    expect(view.querySelector('.receipt-print')).not.toBeNull();
  });
});
