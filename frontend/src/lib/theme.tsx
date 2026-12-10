export type ThemeId = 'oceanic-dark' | 'maritime-light' | 'aurora-night' | 'solar-contrast';

export const THEMES: { id: ThemeId; label: string }[] = [
  { id: 'oceanic-dark', label: 'Deep Oceanic Cosmos' },
  { id: 'maritime-light', label: 'Executive Maritime Daylight' },
  { id: 'aurora-night', label: 'Midnight Aurora' },
  { id: 'solar-contrast', label: 'Solar High-Contrast' },
];

export function isValidTheme(val: string | null): val is ThemeId {
  return THEMES.some((t) => t.id === val);
}
