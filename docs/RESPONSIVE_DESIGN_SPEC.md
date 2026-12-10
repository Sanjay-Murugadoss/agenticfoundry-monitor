# AgenticFoundry — Responsive Design Specification

## Breakpoints & Device Classes
- **Phones (`320px–767px`)**: Single-column stack, compact top app bar (`56px`), fixed bottom navigation bar (`64px` height, `pb-20` main clearance), `>=44px` tap targets, card-based lists instead of wide tables, full-width buttons.
- **Tablets (`768px–1023px`)**: 2-column bento grids, top navigation bar with overflow/admin dropdown, condensed tables.
- **Laptops & Desktops (`1024px–1920px+`)**: `max-w-[1220px]` centered container, 3- and 4-column bento grids, full data tables with sorting/filtering, keyboard `Ctrl/Cmd+K` palette.

## Overflow & Touch Rules
- `overflow-x: hidden` safety on root shell.
- No hover-only critical actions; all actions accessible via tap/click and keyboard.
