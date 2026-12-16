import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { buildOrderPayload } from '../src/api/cloudClient';
import { withTax } from '../src/money';
import { ModifierModal } from '../src/components/ModifierModal';

describe('cart tax', () => {
  it('adds tax on top only when prices exclude it, rounded once in cents like the server', () => {
    expect(withTax(10, { tax_rate: 16, prices_include_tax: false })).toEqual({ tax: 1.6, total: 11.6 });
    expect(withTax(10, { tax_rate: 16, prices_include_tax: true })).toEqual({ tax: 0, total: 10 });
    expect(withTax(9.99, { tax_rate: 8.25, prices_include_tax: false })).toEqual({ tax: 0.82, total: 10.81 });
    expect(withTax(10)).toEqual({ tax: 0, total: 10 });
  });
});

describe('order payload', () => {
  const cart = [
    { menuItemId: 'burger', name: 'Burger', note: 'no onion', customName: 'Burger (no onion)', price: 12.5, qty: 2 },
    { menuItemId: 'soda', name: 'Soda', customName: 'Soda', price: 0.1, qty: 3 },
  ];

  it('sends menu lines for server pricing plus items and total for free plans', () => {
    const payload = buildOrderPayload(cart, { table: 'Table 4' });
    expect(payload.table).toBe('Table 4');
    expect(payload.total).toBe(25.3);
    expect(payload.items).toEqual(['Burger (no onion) x2', 'Soda x3']);
    expect(payload.lines).toEqual([
      { menu_item_id: 'burger', qty: 2, note: 'no onion' },
      { menu_item_id: 'soda', qty: 3 },
    ]);
  });

  it('gives every order its own id so retries can be recognised', () => {
    const first = buildOrderPayload(cart, {});
    const second = buildOrderPayload(cart, {});
    expect(first.id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(first.id).not.toBe(second.id);
  });

  it('offers a free kitchen note instead of made-up priced extras', () => {
    const html = renderToString(React.createElement(ModifierModal, { item: { name: 'Burger', price: 12.5 }, onClose: () => {}, onConfirm: () => {} }));
    expect(html).toContain('Kitchen note');
    expect(html).toContain('12.50');
    expect(html).not.toContain('Truffle');
  });
});
