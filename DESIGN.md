---
name: Commandos Expanded
description: The Academic Ledger — calm, precise, compact university workspaces.
colors:
  forest: "#24584c"
  forest-dark: "#164438"
  forest-wash: "#edf4ef"
  canvas: "#f7f7f2"
  paper: "#fff"
  sidebar: "#f0f2ec"
  ink: "#1d2928"
  text: "#30403c"
  sub: "#59665e"
  line: "#e1e5df"
  line-strong: "#cbd3cb"
  focus: "#1c665a"
  danger: "#a34536"
  warning: "#92631b"
  danger-wash: "#faeeea"
  warning-wash: "#fcf3df"
  warning-text: "#79520d"
typography:
  headline:
    fontFamily: "Georgia, 'Times New Roman', serif"
    fontSize: "30px"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "-0.6px"
  title:
    fontFamily: "Inter, 'Segoe UI', sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.2px"
  body:
    fontFamily: "Inter, 'Segoe UI', system-ui, sans-serif"
    fontSize: "14px"
    lineHeight: 1.5
  supporting:
    fontSize: "13px"
    lineHeight: 1.5
  table-body:
    fontSize: "12px"
    lineHeight: 1.5
  table-heading:
    fontSize: "10px"
    fontWeight: 600
    letterSpacing: "0.04em"
  button-label:
    fontSize: "12px"
    fontWeight: 550
  status-label:
    fontSize: "11px"
    fontWeight: 550
    lineHeight: 1.4
rounded:
  control: "4px"
  surface: "5px"
  floating: "6px"
spacing:
  xs: "4px"
  sm: "8px"
  control-gap: "12px"
  md: "16px"
  section: "20px"
  lg: "24px"
  page-block: "28px"
  page-inline: "32px"
components:
  button-primary:
    backgroundColor: "{colors.forest-dark}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    padding: "6px 11px"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.forest-dark}"
    rounded: "{rounded.control}"
    padding: "6px 11px"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
  card:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.surface}"
  status-success:
    backgroundColor: "{colors.forest-wash}"
    textColor: "{colors.forest-dark}"
    rounded: "{rounded.control}"
    padding: "4px 7px"
  nav-active:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.forest}"
    rounded: "{rounded.floating}"
    padding: "11px 13px"
---

# Design System: Commandos Expanded

## Overview

**Creative North Star: "The Academic Ledger"**

Calm, precise, compact: serif page titles frame restrained controls and tables. The interface supports finding, comparing, and deciding academic records through consistent alignment and grouped actions.

Work surfaces are flat and border-defined. Warm Paper and Soft Sage establish quiet layers; Forest Green directs attention to navigation and actions. Buttons and fields are compact and restrained, with modest shadows reserved for floating inspectors and menus.

**Key Characteristics:**

- Compact records with clear hierarchy.
- Serif page titles and practical sans-serif controls.
- Forest-green actions on warm, light surfaces.
- Flat work surfaces with restrained floating layers.

This is a source-extracted record, not a redesign or a browser-verified audit. Sources: `client/src/index.css`, `client/src/components/layout/appShell.css`, `client/src/editorial.css`, `client/src/portal-refinements.css`, and `client/src/academic-workspaces.css`. `client/src/main.jsx` establishes the global import sequence; component selectors and specificity still determine individual exceptions. Older page styles remain present, especially for dialogs and specialized workflows. The entries below describe the shared portal system; inspect the relevant component before treating an exception as obsolete.

## Colors

The palette combines forest greens with warm neutral paper and sage surfaces. Frontmatter preserves source CSS values; descriptive names explain their use.

### Primary

- **Forest Green** (`forest`): links, selected outlines, navigation emphasis, and quiet actions; source `--forest`.
- **Deep Forest** (`forest-dark`): primary button fills and strong green text; source `--forest-dark`.
- **Forest Wash** (`forest-wash`): success statuses, selected alternatives, and quiet hover surfaces.
- **Focus Green** (`focus`): shared keyboard focus outlines.

### Neutral

- **Warm Paper** (`canvas`): page canvas behind the working surfaces.
- **White Paper** (`paper`): cards, inputs, active navigation items, and topbar.
- **Soft Sage** (`sidebar`): navigation background and neutral status surfaces.
- **Ledger Ink** (`ink`): headings and strong record names.
- **Record Text** (`text`): table values and body copy.
- **Muted Sage** (`sub`): supporting copy, field labels, and metadata.
- **Soft Rule** (`line`) and **Strong Rule** (`line-strong`): row dividers, borders, and control outlines.

### Semantic states

- **Clay Red** (`danger`) and **Clay Wash** (`danger-wash`): destructive or blocked states.
- **Ochre** (`warning`): the root warning token; newer portal status badges use `warning-text` on `warning-wash`.
- Timetable lecture, tutorial, and lab blocks retain distinct green, ochre, and lavender treatments in `editorial.css`; these distinguish session types rather than establish extra brand accents.

**The Semantic State Rule.** Preserve text labels alongside status color. Financial and workflow states retain their exact domain meanings from PRODUCT.md.

## Typography

Georgia with Times New Roman and serif fallbacks provides page titles. Inter with Segoe UI and system sans-serif fallbacks provides shell text and controls. No bundled Inter font or web-font import was found in the scanned client sources; do not assume Inter is installed. Monospace uses `ui-monospace, Consolas, monospace` for code.

### Hierarchy

- **Headline:** the frontmatter headline role describes standard page-header titles. The portal's general heading rule reduces to (26px) at narrow widths, but the more specific page-header rule retains (30px); do not claim a universal mobile size.
- **Title:** compact sans-serif section headings. Earlier editorial styles use larger serif section headings; portal refinements supersede the shared heading style.
- **Body:** the root/shell base is (14px); page descriptions and fields commonly use the supporting role (13px).
- **Table body:** compact record values use the table-body role (12px). Supporting subtitles commonly use (11px).
- **Table heading:** uppercase, modestly tracked labels using the table-heading role. Eyebrows can be (9px), uppercase with (0.09em) tracking; this is an incumbent value, not an accessibility endorsement.
- **Button labels:** compact controls request (550), but the legacy shared primary/secondary/danger rule uses `font-weight:600!important`; actual primary controls can remain (600).

The source uses a practical hierarchy rather than a single mathematical type ratio. Maintain the hierarchy without inventing a new scale.

## Layout

The shared desktop shell is a two-column grid: sidebar (246px), flexible content with `minmax(0,1fr)`. The sidebar becomes (220px) at a maximum width of (1000px). It is sticky, viewport-height, with independently scrolling navigation. The portal main area uses padding (28px 32px) and maximum width (1800px). The refined topbar is (60px) high.

At (1050px) and below, portal main padding becomes (24px). At (760px) the sidebar becomes a (270px) off-canvas panel with a scrim and explicit close control. At (680px), main padding becomes (20px 14px). Portal-refinement specificity can retain the (60px) topbar despite an older mobile (65px) declaration.

Related page actions use wrapping groups, typically with (8px) gaps. Tables use compact cell padding (10px 12px), aligned column headers, and wrapping values. Selected roster, request, and financial tables become stacked labeled records at (680px); other tables retain horizontal scrolling. Do not extrapolate this transformation to every table.

At (768px), specialized planning and student timetables switch to day agendas; planning workspaces collapse to one column. Inspectors move near full-width. Forms have additional narrow-screen rules, including (600px). Print styles remove navigation and topbar and release content width.

**The Grouped Actions Rule.** Align related controls with their record, filter group, or page heading. Preserve the user-confirmed symmetry and compactness requirements across roles, without removing role-specific actions.

## Elevation & Depth

Ordinary cards and work surfaces use tonal separation and single-pixel borders with no shadow. Floating menus and inspectors use modest structural shadows to distinguish an overlapping layer. These are functional depth cues, not ambient decoration.

### Shadow vocabulary

- **Action menu:** `0 4px 14px #1d292812`.
- **Record inspector:** `0 8px 28px #1d292817`.
- **Confirmation dialog:** `0 10px 30px #172e221c` in the academic-workspace override.

Legacy standalone admin dialogs can retain larger shadows and backdrop blur. Do not silently normalize them while documenting the portal.

**The Working Surface Rule.** Keep regular record surfaces flat; reserve elevation for floating interaction layers.

## Shapes

Controls use small corners (4px); standard portal cards use (5px); inspectors and navigation items commonly use (6px). Single-pixel borders provide structure. Status labels are compact rounded rectangles rather than fully rounded pills in the shared portal. Avatars remain circular; specialized offering-publication badges retain their own pill shape. Treat these as contextual exceptions.

## Components

### Buttons

Compact, restrained controls. Portal buttons use white surfaces, Deep Forest text, Strong Rule borders, minimum height (32px), and padding (6px 11px). Primary and submit controls use Deep Forest with white text. Row and refresh actions commonly have a (36px) minimum height. Primary links and specialized controls can retain earlier (38px) sizing. Preserve the component's actual variant rather than applying a single height globally.

Shared hover treatment applies `filter:brightness(.97)` to eligible enabled buttons; quiet actions use Forest Wash. Disabled controls retain reduced opacity and non-actionable cursors from their base styles. The shared shell focus outline uses (3px) Focus Green with (3px) offset; portal fields use the specific field focus treatment below.

### Inputs / Fields

White Paper, Strong Rule borders, small corners, and supporting-size text. Ordinary portal inputs/selects have a (36px) minimum height. Shared input padding comes from the base control or specific field; selects reserve room for their embedded chevron. Portal keyboard focus uses a (2px) Forest Green outline with (2px) offset. Composite search controls move this indication to the wrapper using `:focus-within`.

### Navigation

Soft Sage sidebar with grouped sections, sans-serif links (13px), and active White Paper backgrounds. Active links use Forest Green, heavier text, and a narrow left marker. Breadcrumbs and explicit return links maintain orientation. Mobile navigation uses the off-canvas panel, scrim, close button, and reduced-motion override from the shared shell.

### Cards / Containers

Border-defined White Paper surfaces with restrained corners and no shadow. Padding follows each content structure rather than one universal card inset. Secondary panels distinguish headers with a divider and compact supporting descriptions.

### Status labels

Neutral, success, warning, and danger labels use the frontmatter roles. The newer shared status label uses padding (4px 7px), font size (11px), and weight (550); older badges use separate compact styles. Status labels communicate system state and are not editable fields.

### Filters, record actions, and inspectors

Filter disclosures use a bordered white container, compact summary, count badge, and rotating chevron. Record actions use grouped buttons or an action menu. Floating inspectors preserve context beside the record list and adapt to narrow screens. Their behavior remains owned by the existing React components.

### Timetables and resource states

Timetables preserve day/slot geometry and session-type colors; mobile day agendas provide the corresponding narrow-screen view. Loading, empty, and error states group an icon, explanation, and relevant retry/action control. Retain credit/capacity information, blockers, export controls, print behavior, and row-level CSV errors as required by PRODUCT.md.

Motion is limited to functional transitions and loading feedback: sidebar transform (0.2s), disclosure rotation (0.15s), and loading spinner (1.2s linear infinite). Existing reduced-motion rules suppress these effects.

## Do's and Don'ts

### Do:

- **Do** use the shared green palette and compact portal hierarchy for new workspace surfaces.
- **Do** group related actions and align menus, tables, and controls consistently across roles.
- **Do** provide explicit in-app return, cancel, or breadcrumb navigation.
- **Do** preserve visible keyboard focus, record wrapping, mobile labels, day agendas, and print/export affordances.
- **Do** inspect selector specificity and specialized page styles before reusing a documented value.

### Don't:

- **Don't** promote superseded blue admin styles into the shared portal palette.
- **Don't** add decorative card shadows, excessive whitespace, or isolated floating actions.
- **Don't** change routes, form inputs, interactive flows, requester anonymity, or the exact financial labels while applying this system.
- **Don't** treat source extraction as proof of visual consistency, accessibility compliance, or completed workflow behavior.
