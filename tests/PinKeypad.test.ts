import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { PinKeypad } from '../src/components/PinKeypad';
import { authenticatePin } from '../src/api/cloudClient';
import { createLocalAdmin } from '../src/localPos';

describe('Staff PIN sign-in', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('asks for the station code in cloud mode and remembers it', () => {
    localStorage.setItem('merchantgo.mobile.stationCode', 'WXYZ6789');
    const html = renderToString(React.createElement(PinKeypad, { onAuthenticate: () => {} }));
    expect(html).toContain('Station code');
    expect(html).toContain('WXYZ6789');
  });

  it('does not ask for a station code on an offline register', async () => {
    await createLocalAdmin('Owner', '5678', 'SOLO_FOOD_TRUCK');
    const html = renderToString(React.createElement(PinKeypad, { onAuthenticate: () => {} }));
    expect(html).not.toContain('Station code');
  });

  it('sends the station code with the PIN', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { token: 'staff.x' } }) });
    globalThis.fetch = fetchMock;
    await authenticatePin('ABCD2345', '1234');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ stationCode: 'ABCD2345', pin: '1234' });
  });
});
