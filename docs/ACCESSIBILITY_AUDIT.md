# AgenticFoundry — Accessibility Audit (Target: WCAG 2.2 AA)

## Implemented Controls
1. **Keyboard Navigation**: All navigation links, buttons, tabs, dialogs (`Esc` close), and Command Palette (`Ctrl/Cmd+K`, arrow keys) are keyboard operable.
2. **Visible Focus**: `:focus-visible` enforces a `2px solid var(--brand)` outline with `2px` offset across all themes.
3. **Non-Color Status Indicators**: Every `StatusBadge` combines color with explicit text labels (`VERIFIED`, `NEEDS_REVIEW`, `Completed`, `CRITICAL`).
4. **Reduced Motion**: `@media (prefers-reduced-motion: reduce)` disables ambient and hover animations.
5. **Semantic Landmarks & ARIA**: `<header>`, `<nav>`, `<main>`, `<aside>`, `role="dialog"`, `aria-modal="true"`, `aria-label` on icon-only controls and selects.
6. **Contrast**: `solar-contrast` and `maritime-light` / `oceanic-dark` / `aurora-night` use high-contrast text tokens (`--tx`, `--mut`) on `--bg` and `--card`.
