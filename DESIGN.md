---
name: Snippet Manager
description: Engineering drawing sheet for a Windows snippet manager — paper-white sheets, ink type, blueprint blue reserved for selection and signing.
colors:
  paper: "#fafaf7"
  recess: "#f1f1ec"
  ink: "#16181c"
  ink-hover: "#2b2f37"
  ink-2: "#4e525a"
  ink-3: "#61656c"
  rule: "#d8dad4"
  grid: "#e4e6e4"
  blue: "#1b4fd6"
  blue-deep: "#1642b8"
  blue-soft: "#eef3fd"
  blue-ring: "rgba(27, 79, 214, 0.18)"
  ok: "#1c6b45"
  ok-soft: "#e9f4ee"
  danger: "#b3261e"
  danger-deep: "#971f18"
  danger-active: "#7f1a14"
  danger-soft: "#fbeceb"
  danger-border: "#e3b9b6"
  scrollbar-hover: "#aeb1aa"
  syntax-keyword: "#b31d28"
  syntax-string: "#1c6b30"
  syntax-number: "#005cc5"
  syntax-title: "#6f42c1"
  syntax-meta: "#a8480a"
typography:
  display:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.02em"
  query:
    fontFamily: "'Cascadia Mono', 'Cascadia Code', Consolas, monospace"
    fontSize: "22px"
    fontWeight: 500
    lineHeight: 1.2
  headline:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.35
  title:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.35
  body:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  control:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.3
  field:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  code:
    fontFamily: "'Cascadia Mono', 'Cascadia Code', Consolas, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.65
  label:
    fontFamily: "'Cascadia Mono', 'Cascadia Code', Consolas, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.25
rounded:
  sm: "2px"
  md: "4px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
components:
  button:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "7px 14px"
  button-hover:
    backgroundColor: "{colors.recess}"
    textColor: "{colors.ink}"
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "7px 14px"
  button-primary-hover:
    backgroundColor: "{colors.ink-hover}"
    textColor: "{colors.paper}"
  button-primary-disabled:
    backgroundColor: "{colors.recess}"
    textColor: "{colors.ink-3}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "7px 14px"
  button-danger:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.danger}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "7px 14px"
  button-danger-hover:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.danger}"
  button-danger-solid:
    backgroundColor: "{colors.danger}"
    textColor: "#ffffff"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "7px 14px"
  button-danger-solid-hover:
    backgroundColor: "{colors.danger-deep}"
    textColor: "#ffffff"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "7px 14px"
  button-sm:
    padding: "3px 8px"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.field}"
    rounded: "{rounded.md}"
    padding: "8px 10px"
  token-lang:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink-2}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0 5px"
    height: "18px"
  token-tag:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    typography: "{typography.label}"
    padding: "0 1px"
    height: "18px"
  title-block-cell:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    padding: "2px 6px"
  stamp:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.blue}"
    rounded: "{rounded.sm}"
    padding: "1px 8px"
---

# Design System: Snippet Manager

## Overview

**Creative North Star: "The Engineering Drawing Sheet" (工程图纸)**

Snippet Manager is laid out as a checkable engineering drawing, not a generic command palette. Every surface sits on warm paper white (#fafaf7, 图纸纸白) with near-black ink (#16181c) as the drawing line, and blueprint blue (#1b4fd6) is held back for the moment of decision: the selected row, the focus frame, the index block and the 「已签发」 stamp. Colleagues work in bright office light on Windows, so the system is light-only, high-contrast and flat — line work and type carry structure, not gradients or ornament.

The product's one job is to let someone verify a snippet and sign it off with Enter. The search palette (760×500 frameless sheet) therefore reads like a drawing: a 320px index column numbered 01, 02…, a code paper with a right-hand "N 行" dimension rail, an ink-ruled 3×2 title block, and a fixed footer slot where the stamp lands. The manager window reuses the same sheet language for create/read/update/delete, and the settings and confirm dialogs are small paper sheets lifted over a dimmed window.

This world replaced the previous indigo/gray Tailwind-like look (rounded panels, accent chips, gray tags): the confirmed anti-reference is rounded pills, gray-filled tag chips, gradients, and a decorative accent color on every control. The shipped build keeps the sheet flat: the preview is plain paper with no graph-paper background pattern, and the grid color appears only as hairlines and separators.

**Key Characteristics:**

- Paper-white sheets (#fafaf7) with recessed fields (#f1f1ec) and hairline rules (#d8dad4, #e4e6e4)
- One decision color: blueprint blue (#1b4fd6) for selection, focus, caret, hit marks and the signing stamp; enabled primary buttons are ink-filled (#16181c)
- Windows system fonts only: Segoe UI Variable Text / Segoe UI / Microsoft YaHei UI for prose, Cascadia Mono / Cascadia Code / Consolas for code and drawing annotations
- Locked type scale of 12 / 13 / 14 / 16 / 22px, with tabular numerals for indices, counts and title-block values
- Drawing components: zero-padded index rows, dashed blue selection frame, ink-ruled title block, "N 行" dimension rail, 「已签发」 stamp
- Flat inside windows; only floating sheets lift, with one two-layer panel shadow

## Colors

A warm neutral paper palette, ink text, one blueprint accent reserved for decision and signing, plus muted signing green and check red for outcomes only.

### Primary

- **Blueprint Blue** (#1b4fd6): The single accent. 1.5px dashed selection outline and solid index block on the active row, 2px focus outlines and input focus rings, the search caret, hit highlights (`mark`, 16% tint), and the 2px border and text of the 「已签发」 stamp. Never a button fill.
- **Blueprint Blue Deep** (#1642b8): Declared in base.css as the blueprint hover step; no shipped selector currently consumes it.
- **Blueprint Soft** (#eef3fd): Selected row fill in the search palette and manager list, and the recording-state fill of the shortcut input.
- **Blueprint Ring** (rgba(27, 79, 214, 0.18)): 2px halo around focused inputs, selects and the tags box; the same 18% blue is used for `::selection`.

### Secondary

- **Signing Green** (#1c6b45) on **Signing Green Soft** (#e9f4ee): Success toast, saved flash, the settings 「已保存」 badge, and hljs addition background, paired with a 1px rgba(28, 107, 69, 0.28) border.
- **Check Red** (#b3261e) on **Check Red Soft** (#fbeceb): Copy errors, save/delete/registration failure bars, the outline delete button, and the destructive confirm button. **Check Red Deep** (#971f18) is the solid-red hover fill; error borders use rgba(179, 38, 30, 0.3).

### Neutral

- **Sheet Paper** (#fafaf7): Sheet surface of the search palette, manager window, dialogs, stamp ground, code paper and default button fill; also the manager window's `backgroundColor` in the main process.
- **Sheet Recess** (#f1f1ec): Lower surface: hover fill, kbd caps, shortcut recorder, code editor ground, undo bar, and disabled primary buttons.
- **Ink** (#16181c): Primary text, enabled primary button fill, checked checkbox accent, and the textarea caret in the code editor.
- **Ink Hover** (#2b2f37): Hover fill and border of the ink primary button.
- **Ink 2** (#4e525a): Secondary text: icons, ghost button text, language and tag tokens, pin labels, and the title block's 1px lattice.
- **Ink 3** (#61656c): Annotation gray at ≥4.5:1: field labels, placeholders, hints, empty states, index numerals, title-block `dt`, the tags' `#` prefix, and footer hints.
- **Rule** (#d8dad4): Structural hairlines: header/footer dividers, column border, input and button borders, kbd borders, help divider.
- **Grid** (#e4e6e4): Lighter hairlines: list row separators, the list-head trailing line, and the preview code-paper border.

### Syntax Highlighting

The stock highlight.js theme was removed; base.css defines its own accessible token palette on the recessed code ground (#f1f1ec), all at ≥4.5:1:

- Comments and quotes (#5a626c, italic), keywords / literals / selector tags (#b31d28), strings / tags / names / regexp (#1c6b30), numbers / variables / attributes / selector ids and classes (#005cc5), titles / sections / types / built-ins (#6f42c1), meta / symbols / bullets (#a8480a).
- Deletions use #b31d28 on #fbeceb; additions use #1c6b30 on #e9f4ee; strong is 600 and emphasis is italic.

### Named Rules

**The Blueprint-Only-Ink Rule.** Blueprint blue marks only what the user is deciding or what has just been signed: selection, focus, caret, hit mark and the 「已签发」 stamp. Enabled primary buttons are ink-filled, tags are neutral ink; never introduce a blue CTA, blue chip or blue decorative icon.

**The Outcome-Only Color Rule.** Signing green and check red appear only on results and failures (toasts, saved flash, error bars, destructive actions, diff add/delete); they never decorate neutral controls, metadata or navigation.

**The Legible Annotation Rule.** Ink 3 (#61656c) is the lightest text color allowed and only on paper or recess; placeholders, hints, indices and meta all use it rather than a lighter gray. Do not introduce a faint token below 4.5:1.

## Typography

**Display / Body / Label-Mono Fonts:** Windows system sans (`'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif`) carries all prose, headings and 22px display type; mono (`'Cascadia Mono', 'Cascadia Code', Consolas, monospace`) carries code, the search query, and every drawing annotation. No fonts are bundled — system-only is a distribution constraint, so the fallback chains must stay intact.

### Hierarchy

- **Display** (600, 22px, 1.2, 0.02em): Manager H1 「片段库」 — the only 22px sans setting.
- **Query** (500, 22px, 1.2, mono): Search palette input — the only 22px mono setting, the hero of the palette.
- **Headline** (600, 16px, 1.35): Preview title and settings dialog title.
- **Title** (500, 14px, 1.35): Search and manager list titles (clamped to two lines), snippet title input (14px/500); the shortcut-help overlay title uses 14px/600.
- **Body** (400, 14px, 1.45): Base body; confirm messages run 14px/1.6; preview descriptions run 12px/1.45; dialog messages are 14px.
- **Control / Field** (500, 13px, 1.3 / 400, 13px): Buttons at 500; inputs, selects, tag input, filter boxes, toasts and undo text at 13px/400; small buttons drop to 12px.
- **Code** (400, 13px, 1.65, mono, tab-size 2): Code preview (soft-wrapped) and editor (highlight overlay plus transparent textarea).
- **Label** (400, 12px, 1.25, mono): Tokens, kbd caps, index numerals, title-block cells, counts, footer hints, list heads, field labels and group titles; settings group titles use 12px/600/0.08em, the stamp 12px/600/0.06em, field labels sans 12px/0.04em. Tabular numerals (`font-variant-numeric: tabular-nums`) on indices, counts and title-block values; language tokens uppercase with 0.02em tracking.
- **Locked scale:** only 12, 13, 14, 16 and 22px appear in shipped renderer CSS; no 11px micro-labels and no fractional sizes.

### Named Rules

**The Locked Scale Rule.** Five sizes exist: 12, 13, 14, 16, 22px. New text must take one of these steps; never add 11px, 12.5px, 15px or 18px.

**The Mono-Is-Annotation Rule.** Monospace is for machine text and drawing annotations — query, code, language and tag tokens, index numerals, title-block, kbd hints, counts, footer hints and small group/field annotation labels. Page headings, dialog titles, list titles and sentence copy use the sans stack; never set prose or page/dialog titles (h1/h2) in mono.

## Layout

Two fixed Windows windows share one renderer entry (hash `#/search` and `#/manager`): the search palette is 760×500, frameless, transparent (#00000000), always-on-top, non-resizable, centered and hidden from the taskbar; the manager window is 1000×680 with min 820×560 and window background #fafaf7 in main.

**Search palette.** A 56px search header (padding 0 16px, gap 10px, 18px icon, 22px mono input, right-aligned 12px mono hint) sits above a two-column body: a 320px index column (`border-right: 1px solid var(--rule)`) and a flexible preview. The preview has 12px 14px 10px padding and 10px gaps: head (title 16/600 plus 12px description clamped to two lines), a code paper (1px grid border, 2px radius, padding 12px 12px 10px) paired with a 30px dimension rail carrying the "N 行" label, and a footer block (copy error, then the 3×2 title block pinned with `margin-top: auto`). The bottom bar has 7px 14px padding and 14px gaps: keyboard hints on the left, an 88×24px stamp slot, and a 24px help button. The shortcut help overlay is a 420px sheet inside the palette (16px 18px padding) with a 14px header, 92px key column and a divider note; empty states center at 14px with a small button or kbd hint.

**Manager.** A 12px 18px header (H1 22/600 plus mono count, actions gap 8px) sits over a two-column body: a 320px side column (filter block padding 12px, gap 8px: text filter, two selects side by side, underlined 清除筛选; list rows padding 10px 12px) and the editor. The editor column is centered with max-width 720px, padding 16px 20px 0 and 12px gaps: head (mode label left, Ctrl+S hint right), title field, a field row with a 168px language column and flexible tag box, pinned checkbox, description field, code editor (min-height 240px), and a sticky bottom action dock (padding 10px 0 12px, border-top rule) holding the toast or undo bar above the buttons. At the 820×560 minimum the dock stays visible; the code area keeps its 240px minimum.

**Dialogs.** Settings: 420px wide, padding 16px 20px 12px, gap 12px, two groups split by a 1px rule, footer "Esc 关闭" right-aligned mono. Confirm: 380px wide, padding 20px 20px 16px, gap 16px, message 14px/1.6, actions right-aligned. Masks use rgba(22, 24, 28, 0.28); layering is z-index 1000 for settings, 1100 for confirm, 10 for help inside the palette. The palette help overlay uses a paper scrim rgba(250, 250, 247, 0.94) instead of a dark mask.

**Spacing rhythm.** A 4px base: 4 / 8 / 12 / 16 / 20 / 24px with half-steps 6 / 10 / 14px and 2px for hairline-level gaps in annotations. Headers and footers use 12–18px vertical padding; buttons are 7px 14px (13px text) or 3px 8px (12px text); input padding is 8px 10px; list rows are 9–10px 12px.

**Scrollbars and overflow.** 10px scrollbars, thumb #c7c9c3 (hover #aeb1aa), 5px radius with a 2px transparent border clipped to padding-box, transparent track. Preview code soft-wraps (`white-space: pre-wrap; overflow-wrap: anywhere`) so long lines are never cut; the editor keeps `white-space: pre` with horizontal scrolling. There are no mobile breakpoints; the 820×560 minimum manager size is the only reflow constraint.

## Elevation & Depth

Flat inside windows; elevation belongs only to floating sheets. The search palette and both dialogs float above the desktop with a single two-layer shadow, the shortcut help card uses a lighter one, and the manager window is a flat sheet on the OS window background. Inside a window, depth is expressed by line and recess — 1px rule/grid hairlines, #f1f1ec recessed grounds and #fafaf7 paper — never by drop shadows. The search palette adds a 1px border rgba(22, 24, 28, 0.14) so the transparent-window edge reads on light desktops.

**Shadow Vocabulary**

- `panel` — `0 24px 60px rgba(15, 23, 42, 0.22), 0 2px 6px rgba(15, 23, 42, 0.14)`: search palette, settings dialog, confirm dialog (`--shadow-panel`).
- `help-card` — `0 8px 24px rgba(15, 23, 42, 0.12)`: shortcut help overlay card inside the palette.
- `focus-halo` — `0 0 0 2px rgba(27, 79, 214, 0.18)`: input, select, tags-box and code-editor focus ring; the search header instead uses `inset 0 0 0 2px #1b4fd6`.

### Named Rules

**The One Lift Rule.** Only floating objects cast shadows (search palette, settings dialog, confirm dialog, help card), and only from the two values above. Anything inside a window sits flat on paper; separate with rule/grid hairlines and recess, never with a shadow.

## Shapes

Corners are almost square. A 4px radius (`--radius`) belongs to operable surfaces: buttons, inputs, selects, the tags box, code editor, dialogs, toasts and the undo bar. A 2px micro-radius belongs to drawing annotations: tokens, kbd caps, index numerals, the stamp, the preview code paper, and the help/close icon buttons. Nothing is a pill; the largest curve in the UI is the 5px scrollbar thumb. The title block is strictly square with 1px ink-2 rules and no fill or radius.

Borders do the structural work: 1px `rule` for panel dividers, input/button borders and kbd caps; 1px `grid` for list row separators and code paper; 1px ink-2 for the title-block lattice; 1.5px dashed blueprint blue with `outline-offset: -1.5px` for the selected row (an outline, so selection never shifts layout); 2px solid currentColor for the stamp; 2px solid blue (or a 2px inset box-shadow) for focus. Icons are inline SVG only: stroke-based at 1.3–1.8px (question mark, close, warning, check, tag remove) plus the 18px filled magnifier; no icon font and no emoji glyphs.

### Named Rules

**The Square Drawing Rule.** Information-bearing drawing parts — title block, stamp, index block, tokens, kbd caps — stay square or at 2px. The 4px radius belongs to operable surfaces (buttons, fields, dialogs); no pills and no fully rounded chips.

## Components

Each component opens with its character line, then shape, colors, padding and states.

### Buttons

Quiet ink-and-paper controls with a 1px rule border, 4px radius, 13px/500 text, padding 7px 14px, gap 6px, and 120ms ease transitions on background, border and color. Default `.btn`: paper fill (#fafaf7), ink text; hover recess fill (#f1f1ec) with #c3c6bf border; active #e9e9e3; disabled opacity 0.55 with not-allowed cursor. `.btn--primary`: ink fill and border, paper text; hover #2b2f37; **disabled becomes a ghost** — recess fill, rule border, ink-3 text, opacity 1 — so the only solid element in the UI is an enabled primary action. `.btn--danger`: paper fill, #b3261e text, #e3b9b6 border; hover danger-soft fill and danger border. `.btn--danger-solid`: danger fill, white text, hover #971f18; used only for the destructive confirm in dialogs. `.btn--ghost`: transparent fill and border, ink-2 text, hover recess; used for 放弃修改 / 清空 and disabled when the form is clean. `.btn--sm`: 3px 8px padding, 12px text, used for 撤销, 清除搜索 and 清除筛选. Focus-visible: 2px blue outline at 2px offset. All buttons are `white-space: nowrap; flex: none` so action rows never wrap.

### Inputs, Selects and Checkbox

Fields are paper fill (#fafaf7) with a 1px rule border, 4px radius, 13px text and 8px 10px padding (filters use 7px 9px); the search palette input itself is borderless 22px mono inside the header. On focus, the border turns blueprint blue (#1b4fd6) and a 2px rgba(27, 79, 214, 0.18) halo appears (`.field input/select`, filters, tags box and code editor via `:focus-within`, settings shortcut input); the recorder in recording state takes the blue-soft fill (#eef3fd) with a blue border. Placeholders are ink-3 (#61656c). The tag box is a 36px-min-height flex wrap (5px 8px padding) containing `#`-prefixed tag tokens with 14px remove buttons that turn danger on hover. Checkboxes are 15px native controls with `accent-color: #16181c`; disabled selects are 0.55 opacity.

### Tokens, Pins, Marks and Kbd

Drawing annotations in 12px mono on an 18px box (`display: inline-flex; height: 18px`). `.token--lang`: paper fill, 1px rule border, ink-2 text, uppercase with 0.02em tracking, 2px radius, padding 0 5px — e.g. `BASH`. `.token--tag`: no fill, no border, ink-2 text, padding 0 1px, with a `#` prefix in ink-3 and 1px gap. `.pin`: 12px/500 ink-2 label with a 6px ink-2 square (`.pin-mark`), 4px gap and 6px right margin, shown before a title for pinned snippets. `mark`: inherited text on rgba(27, 79, 214, 0.16), 1px radius, 0 1px padding — query hits in titles. `kbd`: inline-block 12px mono, line-height 16px, padding 0 4px, recess fill, 1px rule border, 2px radius, ink-2 text; consecutive keys have a 3px left margin.

### Sheet Index Row (signature)

The world's signature selection unit, used in both the search palette and the manager list. A full-width row with 10px gap, 9–10px 12px padding, a 1px grid bottom hairline and a pointer cursor: [index] [title block]. The index is a 24×18px 2px-radius mono 12px cell (tabular numerals) reading 01, 02… in ink-3; when active it fills solid blueprint blue (#1b4fd6) with white text. The title is 14px/500 ink at 1.35 line height, clamped to two lines; below it sits a 6px-gap wrapping meta line of language token plus `#` tags. Active state (`.is-active`): blueprint-soft fill (#eef3fd) plus a **full 1.5px dashed blue outline inset by 1.5px** — never a single-side bar, never a layout shift. Hover (non-active): recess fill. In the palette, an empty query shows a pinned "常用 · 按复制次数" mono head with a trailing grid line. Manager rows are buttons and add `:focus-visible` 2px blue outline at offset -2px; palette rows carry ARIA option/listbox state while focus stays in the search input.

### Title Block (signature)

A 3-column × 2-row ink-ruled table at the bottom of the preview, on plain paper with no fill, radius or shadow. Cells stack `dt` (12px mono ink-3 label) over `dd` (12px mono ink, tabular numerals, nowrap with ellipsis), 2px 6px padding, 1px ink-2 borders on top and left plus right and bottom per cell. Order: 标题 / 语言 / 行数, then 说明 / 字符 / 已复制. It is the verification surface before Enter — it carries the full title, description, language, line count, character count and copy count. An empty description shows "—".

### Code Paper, Dimension Rail and Syntax

Code is read on a paper-tinted sheet, not a dark editor: preview code sits inside a 1px grid-bordered sheet (2px radius, 12px 12px 10px padding) in 13px/1.65 mono ink and soft-wraps. A 30px rail to its right draws a 1px rule line with 9px top and bottom ticks and a paper-backed "N 行" label centered on it. The editor uses a 1px rule-bordered recessed box (4px radius, #f1f1ec ground, min-height 240px) with a highlighted `pre` underneath a transparent textarea (`caret-color: #16181c`), 12px 14px padding, 13px/1.65, tab-size 2, and plain `pre` horizontal scrolling; Tab inserts two spaces while Shift+Tab is left to focus. Syntax colors come only from the base.css hljs palette above (comments #5a626c italic, keywords #b31d28, strings #1c6b30, numbers #005cc5, titles #6f42c1, meta #a8480a, all ≥4.5:1 on #f1f1ec).

### Signing Stamp and Status Surfaces

Copy success is a drawn stamp, not a toast: an inline-flex 12px/600 mono label with 0.06em tracking and a 13px check SVG, 2px solid blueprint-blue border, 1px 8px padding, 2px radius, paper fill, rotated -2deg, with `stamp-land` 400ms `cubic-bezier(0.16, 1, 0.3, 1)` (scale 1.35 → 1, rotate -4deg → -2deg, opacity 0 → 1). It lands in the fixed 88×24px footer slot (`aria-live="polite"`), the window waits 450ms before hiding, and in keep-open mode the stamp clears after 1800ms. Copy failure replaces it with a danger-soft bar (6px 9px padding, 13px, #b3261e, 1px rgba(179, 38, 30, 0.3) border, 4px radius, `fade-in` 150ms) and keeps the window open. Editor toasts sit above the action dock (8px 10px padding, 13px, 4px radius, icon plus text; success ok-soft/ok, error danger-soft/danger); success lingers 1500ms, an error 5000ms. The undo bar is a dashed-rule recessed strip (6px 8px 6px 10px padding, 4px radius) with a text-ellipsis message and a small 撤销 button, shown for 5000ms after deletion.

### Dialogs, Help Overlay and Empty States

Dialog sheets are paper fill (#fafaf7), 1px rule border, 4px radius, panel shadow, `panel-in` 150ms/140ms ease-out over a `fade-in` rgba(22, 24, 28, 0.28) mask. Settings (420px): header with 16px/600 title and 26px close button; group titles 12px/600/0.08em mono ink-3; 13px mono shortcut recorder (recess fill, blue-soft recording state); hint 12px/1.5 ink-3 limited to 46ch; inline danger bar; primary 保存, default 恢复默认, and an ok-soft "✓ 已保存" flash for 1.5s; Esc closes (or cancels recording), focus starts in the recorder and Tab is trapped. Confirm (380px): `alertdialog`, initial focus on the cancel button, cancel as default `.btn`, confirm as `.btn--danger-solid` when destructive else `.btn--primary`, actions right-aligned with 8px gap. Palette help overlay: paper scrim, 420px sheet, 14px header with 22px close, key column min-width 92px, divider note 12px/1.5 ink-3. Empty states center an ink-3 message (14px in palette, 13px in manager) with either a 清除搜索 / 清除筛选 small button or a kbd hint for the next step.

### Motion

Four keyframes only: `sheet-in` (140ms ease-out, 6px rise plus 0.995 scale) for the search palette on every show; `panel-in` (140–150ms ease-out, 6px rise plus 0.985 scale) for dialogs; `fade-in` (140–150ms ease-out) for masks, help overlay, toasts and undo bar; `stamp-land` (400ms cubic-bezier(0.16, 1, 0.3, 1)) for the stamp. Micro-transitions are 100–120ms ease (row hover, buttons, input borders). `prefers-reduced-motion: reduce` collapses all animation and transition durations to 0.01ms with one iteration. Persistent status (copy error, unsaved marker, recording state, disabled primary) is static — never conveyed by motion alone.

### Named Rules

**The One Solid Button Rule.** In any action group only the enabled primary action is solid ink; disabled primary drops to the recess/ink-3 ghost (opacity 1), delete stays outline danger, and only a destructive confirmation may be solid red. Never show two filled buttons side by side.

**The Stamp-In-Slot Rule.** The 「已签发」 stamp only appears inside the fixed 88×24px footer slot; success is never a floating toast or an overlay on the search input. The window waits 450ms for the stamp to land before hiding; keep-open lets it fade after 1800ms.

**The Focus-Frame Rule.** Focus is a full blueprint-blue frame — 2px outline at 2px offset (buttons), a 2px inset frame around the entire search header, or a blue border plus 2px blue-ring halo (inputs). Never a single-side accent bar, and never rely on the `.is-active` selection alone for keyboard focus.

## Do's and Don'ts

### Do:

- **Do** start every surface on sheet paper (#fafaf7) and use recess (#f1f1ec) only for inputs, code editor ground, hover and disabled fills.
- **Do** keep blueprint blue (#1b4fd6) for selection, focus, caret, hit marks and the signing stamp; use the 1.5px dashed outline at -1.5px offset as the selection frame.
- **Do** fill the one enabled primary action with ink (#16181c) and make disabled primary a ghost (recess fill, ink-3 text, opacity 1).
- **Do** number rows with two-digit zero-padded mono indices (01, 02…) and fill the active index block solid blue with white text.
- **Do** keep the locked type scale 12 / 13 / 14 / 16 / 22px and use tabular numerals on indices, counts and title-block values.
- **Do** render language as an uppercase bordered mono token, tags as plain mono with an ink-3 `#` prefix, and pinned state as a 6px ink-2 square plus 置顶.
- **Do** give the preview a soft-wrapped code paper, a 30px dimension rail labeled "N 行", and the 3×2 ink-ruled title block at the bottom.
- **Do** lift only floating sheets with `--shadow-panel` (`0 24px 60px rgba(15, 23, 42, 0.22), 0 2px 6px rgba(15, 23, 42, 0.14)`) and give dialogs a 4px radius plus 1px rule border.
- **Do** reserve 1500ms for success toasts, 5000ms for errors and undo, 450ms for the stamp-before-hide wait, and honor `prefers-reduced-motion`.
- **Do** show failures in place with a danger-soft bar, #b3261e text, 1px rgba(179, 38, 30, 0.3) border and the actual reason (no silent failure).
- **Do** keep icons as inline SVG paths (1.3–1.8px strokes; 18px filled magnifier) and fonts strictly Windows system stacks.

### Don't:

- **Don't** fill buttons or chips with blueprint blue; blue is not a CTA color in this system.
- **Don't** use pills, radii above 4px on controls, gradients or glass effects.
- **Don't** give the title block a background, radius or shadow, or wrap it in a card; it is an ink-ruled table on paper.
- **Don't** use gray-filled tag chips or emoji/glyph icons; tags are `#`-prefixed mono text and icons are inline SVG.
- **Don't** add shadows to in-window elements (rows, cards, buttons, toasts) or a third shadow value beyond panel and help-card.
- **Don't** use green or red on neutral controls or metadata; they are outcome-only colors.
- **Don't** set prose, list titles or page/dialog titles (h1/h2) in mono, or go below 12px; no 11px labels and no fractional font sizes.
- **Don't** show the stamp outside its footer slot, stack two toasts, or let copy success overlap the search input.
- **Don't** bundle fonts or depend on a font not shipped with Windows.
