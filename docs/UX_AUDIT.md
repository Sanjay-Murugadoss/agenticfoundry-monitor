# AgenticFoundry — UX Audit

## Issues Identified & Addressed
1. **Mobile Navigation & Table Squishing**: Desktop multi-column tables were hard to read on 320–480px phones. Resolved by introducing mobile bottom navigation, mobile card views for tasks/executions/parts, and responsive grids.
2. **Plain-English Messaging**: Replaced raw technical jargon with human-friendly descriptions and `MetricTooltip` explanations (`P95 Latency`, `Two-Tier Routing`, `Quality Gate`).
3. **Onboarding & Discoverability**: Added dismissible `OnboardingChecklist` and `QuickGuideModal` + `Ctrl/Cmd+K` Command Palette + Global Search (`/api/search`).
4. **Theme Consistency**: All 4 core themes (`oceanic-dark`, `maritime-light`, `aurora-night`, `solar-contrast`) plus optional themes use unified CSS variables (`--bg`, `--card`, `--card2`, `--tx`, `--mut`, `--bd`, `--brand`) across charts, inputs, modals, and badges.
