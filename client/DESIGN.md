---
name: Commandos Expanded Workspace
description: Compact academic operations workspace with neutral surfaces and semantic status color.
colors:
  canvas: "#fff"
  paper: "#fff"
  sidebar: "#fafafa"
  ink: "#18181b"
  text: "#27272a"
  muted: "#64646e"
  line: "#e4e4e7"
  line-strong: "#d4d4d8"
  wash: "#f4f4f5"
  focus: "#52525b"
  lecture: "#e1ece5"
  tutorial: "#f5edda"
  lab: "#e8e7ee"
typography:
  title:
    fontFamily: "Inter, 'Segoe UI', system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 650
    lineHeight: 1.2
    letterSpacing: "-.025em"
  heading:
    fontFamily: "Inter, 'Segoe UI', system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-.02em"
  body:
    fontFamily: "Inter, 'Segoe UI', system-ui, sans-serif"
    fontSize: "15px"
    lineHeight: 1.4
  table:
    fontFamily: "Inter, 'Segoe UI', system-ui, sans-serif"
    fontSize: "14px"
    lineHeight: 1.4
rounded:
  meeting: "4px"
  control: "6px"
  dialog: "8px"
spacing:
  tight: "4px"
  small: "8px"
  panel: "12px"
  dialog: "16px"
  main: "18px 24px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
  search-field:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.control}"
    padding: "0 10px"
  tab-active:
    textColor: "{colors.ink}"
    padding: "8px 12px"
  table-cell:
    typography: "{typography.table}"
    padding: "10px 12px"
---

# Design System: Commandos Expanded Workspace

## Overview

**Creative North Star: "The Academic Workbench"**

The implemented workspace uses quiet neutral surfaces, compact controls and readable records. Academic status and meeting types retain meaningful color; navigation and routine actions stay neutral. This is a descriptive name for the current implementation, not a separate brand decision.

**Key Characteristics:**
- Compact, readable records.
- Fixed shell with local scrolling.
- Semantic color and persistent detail state.

Source of truth: `src/workspace-ux.css`, loaded after the legacy styles; font family and meeting colors originate in `src/index.css`. The workspace overrides supersede the earlier green shell palette.

## Colors

Primary actions use ink on paper. Neutral surfaces distinguish the sidebar, table headings and hover states through small tonal changes. The frontmatter records the actual shared values, rather than replacing their legacy variable names in code.

**The Semantic Color Rule.** Keep success, warning, danger, eligibility, probation and lecture/tutorial/lab tones distinct; do not flatten meaningful pills into the neutral action palette.

## Typography

Body text uses the body role; table cells, controls, labels and supporting text use the table role. Tabular numerals align numeric table values. Mobile page titles reduce to (24px). Font loading follows the existing application; the stack falls back to Segoe UI or the system sans serif.

## Layout

Desktop shell: sidebar (240px), header (52px), viewport height (100dvh). Main content uses the frontmatter spacing. The header carries Back and breadcrumbs. Accordion navigation groups avoid a separate sidebar scroll area.

**The Local Scroll Rule.** Keep the shell fixed and let table and timetable bodies scroll inside their panels, with sticky table headings.

Search takes roughly (55%) of the toolbar, with up to three quick filters sharing the remainder. At (1100px) the toolbar wraps and main padding contracts. At (760px) the sidebar becomes a mobile drawer and filters stack. Short screens at (650px) receive tighter spacing.

Oversized non-table content automatically expands the same mounted route into a native, scrollable dialog. This is the deliberate small-screen/zoom compromise to keep forms reachable without discarding drafts. Compact view and Expand section provide explicit controls.

## Elevation & Depth

Panels are flat, with border and surface tone providing structure. Filter popups use the existing elevated shadow; the expanded workspace uses a dim backdrop. Shadow values belong in `.impeccable/design.json`.

## Shapes

Controls and record panels use the control radius, meetings use the tighter meeting radius, and the expanded dialog uses the dialog radius. Prefer shared strips and dividers over nested cards.

## Components

- `AppShell` owns grouped navigation, compact header, Back and breadcrumbs. `WorkspaceSurface` measures overflow while preserving the route subtree.
- `SearchAndFilterBar` and `MultiFilterSelect` share searchable checkbox filters, clear controls and a More filters dialog. `multiQuery` adapts OR selections to scalar endpoints by collecting all server pages before filtering and repagination; different filter groups combine with AND.
- `ClickableRow` makes the row a pointer target and retains a real keyboard link/button, revealed on focus. Nested controls retain their own actions; a chevron signals navigation.
- `DetailTabs` supports arrow/Home/End navigation and keeps visited panels mounted. `PagedItems` keeps records mounted while presenting one at a time.
- Advisor and coordinator student details group related record sections in tabs. `StudentPlansTab` links editing to the existing protected graduation-plan builder.
- `TimetableGrid` uses `weeklyTimeline` from `src/utils/timetableLayout.js`: days are rows, time runs horizontally, overlap lanes prevent collisions, and empty days remain visible. Normal, advising, draft, review and swap views share this renderer.
- Tailwind uses the official Vite plugin. Theme and utilities are imported without Preflight to preserve existing form behavior.

## Do's and Don'ts

### Do:
- Do reuse the shared search, row, tab and timetable primitives.
- Do preserve semantic status colors and visible keyboard focus.
- Do keep drafts mounted when changing tabs or expanding a workspace.

### Don't:
- Don't add redundant Open or View profile controls beside a navigable row.
- Don't filter only one server page when supporting multiple scalar filter values.
- Don't replace existing protected routes or API contracts for presentation changes.
