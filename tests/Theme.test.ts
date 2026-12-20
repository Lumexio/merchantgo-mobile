// @ts-nocheck -- the same stylesheet check as web and desktop; types add nothing to what it checks.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// WCAG relative luminance and contrast ratio.
const luminance = hex => {
  const [r, g, b] = hex.match(/\w\w/g).map(x => parseInt(x, 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe('Comet Pocket Machinery patterns (Android)', () => {
  const css = readFileSync('src/index.css', 'utf8'); // vitest runs from the repo root
  const value = (block, name) => block.match(new RegExp(`--${name}:\\s*#([0-9a-f]{6})`, 'i'))?.[1];
  const root = css.match(/\{[^}]*--primary:[^}]*\}/)[0];

  it('puts readable text on the staff buttons in every theme', () => {
    expect(css).toMatch(/\.btn-staff\s*\{[^}]*background:\s*var\(--action\);\s*color:\s*var\(--on-action\)/);
    expect(root).toMatch(/--action:\s*var\(--primary\)/);
    for (const [block] of css.matchAll(/\{[^}]*--primary:[^}]*\}/g)) {
      const onAction = value(block, 'on-action') || value(root, 'on-action');
      expect(contrast(onAction, value(block, 'action') || value(block, 'primary')), block.slice(0, 40)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps text colours readable on the light themes', () => {
    for (const name of ['light-default', 'light-warm']) {
      const block = css.match(new RegExp(`\\[data-theme="${name}"\\] \\{[^}]*\\}`))[0];
      for (const token of ['primary', 'accent-success', 'accent-error', 'accent-warning', 'text-muted']) {
        expect(contrast(value(block, token), 'ffffff'), `${name} ${token}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(value(block, 'on-success'), value(block, 'accent-success')), `${name} on-success`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('opens on the paper theme with outlined, square controls', () => {
    expect(readFileSync('index.html', 'utf8')).toMatch(/<html[^>]*data-theme="light-default"/);
    expect(css).toMatch(/\.glass-tablet\s*\{[^}]*border:\s*2px solid var\(--outline\)/);
    expect(root).toMatch(/--radius-md:\s*0;/);
  });
});
