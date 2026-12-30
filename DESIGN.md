---
name: "Cairn"
description: "Traverse, the shared design for Cairn's private library, editor and reading controls."
colors:
  page: "#fbfbf6"
  paper: "#fffefa"
  rule: "#dae3da"
  field-rule: "#73877c"
  ink: "#123a32"
  muted: "#586d65"
  action: "#114c3a"
  on-action: "#fffdf0"
  wash: "#e5eee4"
  focus: "#188368"
  hot: "#b94c18"
  capstone: "#df692d"
  star: "#e89829"
  cover: "#103c34"
  cover-ink: "#fffdf0"
  cover-focus: "#ffca98"
  shared: "#e2f0e5"
  shared-ink: "#216147"
  error: "#893423"
  danger: "#9b372e"
  dark-page: "#0e2425"
  dark-paper: "#193233"
  dark-ink: "#ecf4de"
  dark-action: "#b0e1bc"
  dark-hot: "#ffb17e"
  dark-cover: "#0b2929"
  minimal-page: "#fff"
  minimal-ink: "#111"
  futuristic-page: "#1a1b26"
  futuristic-ink: "#c0caf5"
  futuristic-action: "#bb9af7"
typography:
  headline: {fontFamily: "Bricolage Grotesque, Hanken Grotesk, sans-serif", fontSize: 2.125rem, fontWeight: 720, lineHeight: 1.13, letterSpacing: -0.022em}
  wordmark: {fontFamily: "Bricolage Grotesque, Hanken Grotesk, sans-serif", fontSize: 2.0625rem, fontWeight: 800, lineHeight: 1, letterSpacing: -0.035em}
  heading: {fontFamily: "Bricolage Grotesque, Hanken Grotesk, sans-serif", fontSize: 1.25rem, fontWeight: 720, lineHeight: 1.22, letterSpacing: -0.022em}
  body: {fontFamily: "Hanken Grotesk, system-ui, sans-serif", fontSize: 0.9375rem, fontWeight: 500, lineHeight: 1.45}
  button: {fontFamily: "Hanken Grotesk, system-ui, sans-serif", fontSize: 0.9375rem, fontWeight: 650, lineHeight: 1.18}
  label: {fontFamily: "Hanken Grotesk, system-ui, sans-serif", fontSize: 0.8125rem, fontWeight: 500}
  meta: {fontFamily: "Hanken Grotesk, system-ui, sans-serif", fontSize: 0.75rem, fontWeight: 500}
  prose: {fontFamily: "Source Serif 4, Georgia, serif", fontSize: 1.25rem, fontWeight: 400, lineHeight: 1.62}
  code: {fontFamily: "ui-monospace, SF Mono, Menlo, Consolas, monospace", fontSize: 0.9375rem, lineHeight: 1.75}
rounded:
  mark: 4px
  control: 9px
  menu: 11px
  panel: 14px
  round: 50%
spacing:
  space-1: 4px
  space-2: 8px
  space-3: 12px
  space-4: 16px
  space-5: 20px
  space-6: 24px
  space-7: 32px
  space-8: 48px
  control-height: 40px
  control-height-small: 36px
  touch-target: 44px
components:
  button-primary: {backgroundColor: "{colors.action}", textColor: "{colors.on-action}", typography: "{typography.button}", rounded: "{rounded.control}", padding: "8px 16px", height: 40px}
  button-quiet: {backgroundColor: "{colors.wash}", textColor: "{colors.action}", typography: "{typography.button}", rounded: "{rounded.control}", padding: "8px 16px", height: 40px}
  field: {backgroundColor: "{colors.paper}", textColor: "{colors.ink}", typography: "{typography.body}", rounded: "{rounded.control}", padding: "8px 12px", height: 40px}
  collection-active: {backgroundColor: "{colors.wash}", textColor: "{colors.action}", rounded: "{rounded.control}", padding: "0 12px"}
---

# Cairn design system

## Traverse

The owner often remembers one sentence from a page. Put search in the mountain header, keep the page titles in a single column and leave room for the sentence that identifies each result. The date groups give the owner another way to retrace their work.

Cairn uses the mountain scene once, above the library. The other screens keep the three stones and the wordmark. On a visitor's screen the mark has no link into the library. When the owner hides branding, give the content the whole viewport.

## Colour

[Interface tokens](internal/cairn/ui/tokens.css) supply the colours for the app and the previews in Settings. [Theme rules](internal/cairn/ui/themes.css) cover structural differences.

- Cairn uses forest ink on warm ivory. Give the primary action a solid forest fill and selected filters a pale green wash. Use the burnt orange accent for date symbols and time limits. The top stone has its own orange. Keep gold for filled stars and give the control an accessible state.
- Dark uses blue-green paper with pale green type. Raised menus use lighter paper. System follows the device and shares the exact Dark token values at night.
- Minimal uses black type, straight edges and system fonts. It downloads no fonts, even for theme samples. Futuristic keeps its indigo background, violet actions and DM Sans.
- Spell out Private and Shared on wide screens. On narrow library rows give each access icon a descriptive accessible name. A lock or clock adds information about access. Keep destructive actions red and give permanent deletion its own confirmation.

## Typography

Use Hanken Grotesk for controls, list titles, snippets and bylines. Use Bricolage Grotesque for the wordmark and headings. Set the wordmark at 800 and page headings at 720. Library item titles and day headings use 600. Mark unread items with a dot. Keep dates and counts at least 12px and align numbers with tabular figures.

Use Source Serif 4 for prose in the interface. It loads when the browser first needs it. Keep Markdown, keys and code in monospace. The [report stylesheet](internal/cairn/report.css) belongs to the document inside the frame. Custom HTML keeps its original design. The optional [public homepage](internal/cairn/ui/home/home.css) has its own layout and mark.

## Layout and controls

- Keep the library and top bar aligned. The desktop list grows from 1120px to 1320px on wide displays. Keep the mountain scene between 144px and 172px high on desktop and 156px with two rows of controls on phones. Filtering must leave the skyline still. Keep controls above the rows. Use a narrow date column on desktop and move the date above its group on phones. Separate groups and rows with rules. Save shadows for menus, dialogs and raised sheets.
- On phones, centre the artwork across both lines of a library row. Align the group count and star with the title, then the sharing icon and menu with the creator and tags. Keep filenames and sizes in file previews.
- Use one owner header grid for the logo, search, Settings and New page. Pin it above settings and forms. In the editor, pin the writing toolbar instead. Align the private reader’s logo to the same edge and keep its reading actions. Check that section links land below every pinned row.
- Keep search reachable by keyboard and touch. Show the selected result before Enter opens it. Escape returns focus to the launcher. Respect the owner's shortcut preferences.
- In the editor, keep the page title and saving controls visible across writing and preview modes. Distinguish a local draft from a saved page. Show the effect of sharing before the owner saves.
- Keep the field and its error together. Group the host and link name under one focus ring. Retain typed values on failure and focus the first invalid field.
- In Settings, keep section links beside the forms while both fit. Show a new agent key once. Keep it separate from the setup text.
- Only the owner sees the original request, neighbouring pages and management controls. Preserve the reading order without JavaScript. Keep stored HTML in its sandbox.

## Verification

Check at 1440, 820, 390 and 320px in all themes, including both System modes. Try long titles, no results, keyboard navigation and touch. Check the content-only reader separately.

Use the 2px keyboard ring from [focus.css](internal/cairn/ui/focus.css). Keep text at 4.5:1 contrast or better and large text, field edges and focus at 3:1. Use 44px touch targets. Fields grow to 17px on touch devices. Respect reduced motion and keep rows still when results change.
