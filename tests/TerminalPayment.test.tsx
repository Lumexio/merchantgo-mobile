// @ts-nocheck -- the same behaviour test as desktop; types add nothing to what it checks.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { UIHost } from '../src/components/ui';
import { cancelTerminalCharge, createTerminalCharge, getTerminalCharge } from '../src/api/cloudClient';

vi.mock('../src/api/cloudClient', async (actual) => ({
  ...(await actual()),
  createTerminalCharge: vi.fn(),
  getTerminalCharge: vi.fn(),
  cancelTerminalCharge: vi.fn(),
}));
const { TERMINAL_KEY, TerminalPaymentHost, payByCard, payCardParts } = await import('../src/components/TerminalPayment');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const charge = (id, status, amount = 27.5) => ({ charge: { id, status, amount, status_detail: status.toLowerCase() } });
const button = text => [...document.querySelectorAll('button')].find(b => b.textContent === text);

describe('card payments on a Mercado Pago terminal (Android)', () => {
  beforeEach(async () => {
    document.body.innerHTML = '';
    localStorage.clear();
    localStorage.setItem('merchantgo.lang', 'en');
    vi.useFakeTimers();
    [createTerminalCharge, getTerminalCharge, cancelTerminalCharge].forEach(mock => mock.mockReset());
    const view = document.createElement('div');
    document.body.appendChild(view);
    await act(async () => { createRoot(view).render(<><TerminalPaymentHost /><UIHost /></>); });
  });
  afterEach(() => vi.useRealTimers());

  it('keeps the old flow when this register has no terminal', async () => {
    expect(await payByCard({ token: 't', amount: 10 })).toEqual({ ok: true });
    const parts = [{ method: 'CASH', amount: 5 }, { method: 'CARD', amount: 5 }];
    expect((await payCardParts({ token: 't', payments: parts })).payments).toBe(parts);
    expect(createTerminalCharge).not.toHaveBeenCalled();
  });

  it('charges the terminal and resolves with the approved charge', async () => {
    localStorage.setItem(TERMINAL_KEY, 'NEWLAND_N950__A1');
    createTerminalCharge.mockResolvedValue(charge('tc_1', 'PENDING'));
    getTerminalCharge.mockResolvedValue(charge('tc_1', 'APPROVED'));
    const paid = payByCard({ token: 't', amount: 27.5 });
    await act(async () => {});
    expect(createTerminalCharge).toHaveBeenCalledWith('t', 'NEWLAND_N950__A1', 27.5);
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    expect(await paid).toEqual({ ok: true, terminalChargeId: 'tc_1' });
  });

  it('reports a timeout and lets the cashier give up', async () => {
    localStorage.setItem(TERMINAL_KEY, 'NEWLAND_N950__A1');
    createTerminalCharge.mockResolvedValue(charge('tc_2', 'PENDING'));
    getTerminalCharge.mockResolvedValue(charge('tc_2', 'EXPIRED'));
    const paid = payByCard({ token: 't', amount: 27.5 });
    await act(async () => {});
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    expect(document.body.textContent).toContain('The terminal timed out before the customer paid.');
    await act(async () => { button('Cancel payment').click(); });
    expect(await paid).toEqual({ ok: false });
  });

  it('stops a split part way and reports what was already charged', async () => {
    localStorage.setItem(TERMINAL_KEY, 'NEWLAND_N950__A1');
    createTerminalCharge.mockResolvedValueOnce(charge('tc_a', 'APPROVED', 10)).mockRejectedValueOnce(new Error('Terminal offline'));
    const result = payCardParts({ token: 't', payments: [{ method: 'CARD', amount: 10 }, { method: 'CARD', amount: 20 }] });
    await act(async () => {});
    await act(async () => {});
    expect(document.body.textContent).toContain('Terminal offline');
    await act(async () => { button('Cancel payment').click(); });
    expect(await result).toEqual({ payments: null, charges: [{ id: 'tc_a', amount: 10 }] });
  });

  it('keeps earlier approvals when no terminal is available on a retry', async () => {
    const result = await payCardParts({ token: 't', payments: [{ method: 'CARD', amount: 10 }], approved: [{ id: 'tc_a', amount: 10 }] });
    expect(result.charges).toEqual([{ id: 'tc_a', amount: 10 }]);
  });

  it('reuses a charge from a failed try for a part of the same amount', async () => {
    localStorage.setItem(TERMINAL_KEY, 'NEWLAND_N950__A1');
    createTerminalCharge.mockResolvedValueOnce(charge('tc_b', 'APPROVED', 20));
    const result = payCardParts({ token: 't', payments: [{ method: 'CARD', amount: 10 }, { method: 'CARD', amount: 20 }], approved: [{ id: 'tc_a', amount: 10 }] });
    await act(async () => {});
    await act(async () => {});
    expect(await result).toEqual({
      payments: [{ method: 'CARD', amount: 10, terminal_charge_id: 'tc_a' }, { method: 'CARD', amount: 20, terminal_charge_id: 'tc_b' }],
      charges: [{ id: 'tc_a', amount: 10 }, { id: 'tc_b', amount: 20 }],
    });
    expect(createTerminalCharge).toHaveBeenCalledTimes(1);
  });
});
