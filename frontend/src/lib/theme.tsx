export type ThemeId =
  | 'oceanic-dark'
  | 'aurora-night'
  | 'obsidian-emerald'
  | 'maritime-light'
  | 'solar-contrast'
  | 'pearl-rose';

export const THEMES: { id: ThemeId; label: string; group: 'Dark' | 'Light' }[] = [
  { id: 'oceanic-dark', label: '🌙 Deep Oceanic Cosmos', group: 'Dark' },
  { id: 'aurora-night', label: '🌙 Midnight Aurora', group: 'Dark' },
  { id: 'obsidian-emerald', label: '🌙 Obsidian Emerald', group: 'Dark' },
  { id: 'maritime-light', label: '☀️ Maritime Daylight', group: 'Light' },
  { id: 'solar-contrast', label: '☀️ Solar High-Contrast', group: 'Light' },
  { id: 'pearl-rose', label: '☀️ Pearl & Indigo', group: 'Light' },
];

export function isValidTheme(val: string | null): val is ThemeId {
  return THEMES.some((t) => t.id === val);
}
