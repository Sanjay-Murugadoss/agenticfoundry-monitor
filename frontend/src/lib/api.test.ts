import { describe, expect, it } from 'vitest';
import { normalizeApiBaseUrl } from './api';
import { formatCurrency, formatTokens } from './format';
import { isValidTheme, THEMES } from './theme';
import { MAX_PART_BYTES, splitFileInto50MbParts } from './browserOcr';

describe('normalizeApiBaseUrl', () => {
  it('falls back to localhost in dev and Render backend in prod when empty', () => {
    expect(normalizeApiBaseUrl('', false)).toBe('http://localhost:8000/api');
    expect(normalizeApiBaseUrl(undefined, false)).toBe('http://localhost:8000/api');
    expect(normalizeApiBaseUrl('', true)).toBe('https://agenticfoundry-backend.onrender.com/api');
    expect(normalizeApiBaseUrl('undefined', true)).toBe('https://agenticfoundry-backend.onrender.com/api');
  });

  it('prepends https:// for bare Render hostnames and upgrades http:// ononrender.com', () => {
    expect(normalizeApiBaseUrl('agenticfoundry-backend-xxxx.onrender.com', true)).toBe(
      'https://agenticfoundry-backend-xxxx.onrender.com/api'
    );
    expect(normalizeApiBaseUrl('http://agenticfoundry-backend.onrender.com', true)).toBe(
      'https://agenticfoundry-backend.onrender.com/api'
    );
  });

  it('preserves https:// and avoids duplicate /api', () => {
    expect(normalizeApiBaseUrl('https://my-api.onrender.com/api/', true)).toBe('https://my-api.onrender.com/api');
    expect(normalizeApiBaseUrl('https://my-api.onrender.com/', true)).toBe('https://my-api.onrender.com/api');
  });
});

describe('formatters and themes', () => {
  it('formats tokens and currency', () => {
    expect(formatTokens(1820000)).toBe('1.82M');
    expect(formatTokens(7400)).toBe('7.4K');
    expect(formatCurrency(1.5, 'USD')).toBe('$1.50');
    expect(formatCurrency(1, 'INR', 84.5)).toBe('₹84.50');
  });

  it('validates all 6 color themes', () => {
    expect(THEMES.map((t) => t.id)).toEqual([
      'oceanic-dark',
      'aurora-night',
      'obsidian-emerald',
      'maritime-light',
      'solar-contrast',
      'pearl-rose',
    ]);
    expect(isValidTheme('obsidian-emerald')).toBe(true);
    expect(isValidTheme('pearl-rose')).toBe(true);
    expect(isValidTheme('invalid-theme')).toBe(false);
  });

  it('splits files > 50 MB into 50 MB RAM-safe parts without copying', () => {
    const mockFile = {
      name: 'huge_manual.pdf',
      size: 120 * 1024 * 1024,
      type: 'application/pdf',
      slice: (start: number, end: number, type?: string) => new Blob([new Uint8Array(0)], { type }) as any,
    } as unknown as File;
    const parts = splitFileInto50MbParts(mockFile, MAX_PART_BYTES);
    expect(parts).toHaveLength(3);
    expect(parts[0].size).toBe(50 * 1024 * 1024);
    expect(parts[1].size).toBe(50 * 1024 * 1024);
    expect(parts[2].size).toBe(20 * 1024 * 1024);
    expect(parts[0].filename).toBe('huge_manual_part1of3.pdf');
    expect(parts[2].filename).toBe('huge_manual_part3of3.pdf');
  });
});
