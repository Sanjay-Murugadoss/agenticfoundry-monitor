# Responsive Test Results

| Viewport Class | Navigation Pattern | Layout Behavior | Overflow |
|---|---|---|---|
| Phones (`320px–767px`) | Compact top bar + 5-item bottom nav (`Home`, `Fleet`, `Tasks`, `Docs`, `More` drawer) | Single-column stack, card-based records, `>=44px` tap targets | No horizontal overflow (`cosmos-container` + `pb-24`) |
| Tablets (`768px–1023px`) | Top bar + wrapped nav tabs + Admin dropdown | 2-column bento grids | Clean |
| Desktop (`1024px–1920px+`) | Full top navigation + `max-w-[1220px]` centered container | 3- and 4-column bento grids, full data tables | Clean |
