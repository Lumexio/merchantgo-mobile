// @ts-nocheck -- the same behaviour test as web and desktop; types add nothing to what it checks.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Dialog, UIHost, ask, askText, notify } from '../src/components/ui';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

async function render(element) {
  const view = document.createElement('div');
  document.body.appendChild(view);
  await act(async () => { createRoot(view).render(element); });
  return view;
}
const key = (target, name, shiftKey = false) => target.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true }));

describe('shared dialog and notices', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.setItem('merchantgo.lang', 'en');
  });

  it('moves focus in, keeps Tab inside, closes on Escape and gives focus back', async () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const onClose = vi.fn();
    const view = document.createElement('div');
    document.body.appendChild(view);
    const root = createRoot(view);
    await act(async () => { root.render(<Dialog onClose={onClose} aria-label="Test"><button>First</button><button>Last</button></Dialog>); });

    const dialog = view.querySelector('[role="dialog"]');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement.textContent).toBe('First');
    const [first, last] = dialog.querySelectorAll('button');
    last.focus();
    key(last, 'Tab');
    expect(document.activeElement).toBe(first);
    key(first, 'Tab', true);
    expect(document.activeElement).toBe(last);
    key(last, 'Escape');
    expect(onClose).toHaveBeenCalled();

    await act(async () => { root.render(<></>); });
    expect(document.activeElement).toBe(opener);
  });

  it('asks a question and resolves with the answer, or false/null when cancelled', async () => {
    const view = await render(<UIHost />);
    let yes;
    await act(async () => { ask('Close the shift?').then(value => { yes = value; }); });
    expect(view.querySelector('[role="dialog"]').textContent).toContain('Close the shift?');
    await act(async () => { view.querySelector('[role="dialog"] button[type="submit"]').click(); });
    expect(yes).toBe(true);

    let reason = 'unset';
    await act(async () => { askText('Why?').then(value => { reason = value; }); });
    const input = view.querySelector('[role="dialog"] input');
    expect(input.labels[0].textContent).toBe('Why?');
    expect(document.activeElement).toBe(input);
    key(input, 'Escape');
    await act(async () => {});
    expect(reason).toBeNull();
    expect(view.querySelector('[role="dialog"]')).toBeNull();
  });

  it('announces notices, errors as alerts', async () => {
    const view = await render(<UIHost />);
    await act(async () => { notify('Saved'); notify('Network error', 'error'); });
    expect(view.querySelector('[role="status"]').textContent).toContain('Saved');
    expect(view.querySelector('[role="alert"]').textContent).toContain('Network error');
  });
});
