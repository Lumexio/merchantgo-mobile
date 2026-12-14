import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { buildOrderPayload } from '../src/api/cloudClient';
import { ModifierModal } from '../src/components/ModifierModal';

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
    const html = renderToString(React.createElement(ModifierModal, { item: { name: 'Burger', price: '$12.50' }, onClose: () => {}, onConfirm: () => {} }));
    expect(html).toContain('Kitchen note');
    expect(html).toContain('12.50');
    expect(html).not.toContain('Truffle');
  });
});
