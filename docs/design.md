# Drawlith design language

Drawlith is a personal whiteboard: one person's boards, sometimes shared. The canvas is the
product; everything else either helps you get to a board or helps you work on it, then gets out
of the way.

## What went wrong before

The first two versions boxed the canvas in with docked chrome on all four sides, showed fourteen
unlabelled tool icons, kept a long property panel open even with nothing selected, mixed four
unrelated hues (grey-green, yellow, magenta, navy), and set nearly everything at 12–13px. The
dashboard was a sidebar and a grid of cards. Every secondary surface was an afterthought.

## Directions considered

1. **Docked workbench** (Figma UI2 style): fixed toolbars and inspector around the canvas.
   Efficient for experts, but it is what failed: the canvas loses a third of the screen.
2. **Command-only** (Muse style): almost no chrome, everything through keys and a palette.
   Beautiful, but a first-time user cannot discover anything.
3. **Instruments on a sheet** (chosen): the canvas runs edge to edge. Tools live in a labelled
   tray at the bottom; style controls appear beside what you selected, only when something is
   selected or a drawing tool is active; navigation and sharing sit in small corner instruments.
   It keeps the canvas primary, makes every tool readable by name, and still keeps one-key
   shortcuts for experts.

For the home page: **a library on a table.** The page is a slightly darker table (`table`), and
every board is a sheet lying on it, in the board's own light or dark, showing its drawing, with its name written underneath
rather than boxed into a card. The board you touched last is the way back in: a large sheet with
its name set in display type and an *Open* action, with the next few recent boards beside it.
The grid begins with a blank dashed sheet, *New board*, so creating sits where boards live.
Before the first board there is one large sheet whose strokes draw themselves once, and the
sheet itself is the button. Folders are a tree in the sidebar; the active place is a small sheet
on the table too. No statistics, gradients or filler cards: empty table is intentional space.

For the front door (`/` without an account): **one sheet on the table, already in use.** A short
headline and one action (*Start drawing*) sit above a live piece of board you can draw on with the
pen or the marker, wearing the app's real instruments. Mira, a teammate, circles the last step once,
which is the page's only unprompted motion. What you draw comes with you onto your first board.
No feature grid, no screenshot in a browser frame: the board is the pitch. Sign-in uses the same
header, footer and table, with the form as the one sheet on it.

## Principles

- **The canvas is the work.** Chrome floats on it, is compact, and leaves when it isn't needed.
- **Name things.** Tools carry text labels; tooltips say what a tool does and its key; property
  controls show their current value, not just an icon.
- **Two materials.** *Instruments* (tool tray, style bar, corner controls, toasts, bulk-action
  bar, the dashboard's command band) are dark ink objects in both themes. *Documents* (dialogs,
  menus, popovers, pages) are paper. You can always tell a control you hold from a page you read.
- **One colour means "you".** Cobalt marks selection on the canvas, the active tool, the chosen
  option and your own cursor. Nothing else uses it, so it always answers "what am I acting on?".
- **Progressive disclosure.** Frequent things are one click; rarer things sit one level down
  (shape families, arrowheads, layer order), never more.

## Mark and name

The mark is a standing stone (the "lith") on an ink tile, with one line drawn across its face and
the pen, in cobalt, still at the end of the stroke. The name is set lowercase, condensed and bold
(`drawlith`), with the dot of the i replaced by the same cobalt pen. Both live in
`src/ui/wordmark.tsx`; the favicon (`src/app/icon.svg`, `public/icon.svg`) is the same drawing with
fixed colours.

## Colour on the canvas

Colours are drawn exactly as picked in both themes; only the default ink, background and grid swap
to dark values on screen (`src/features/editor/dark-canvas.ts`). Previews of boards follow the
same rule: one picture for each theme, never inverted (`src/features/editor/thumbnail.ts`).

## Removing things

What can be put back goes at once and offers Undo (the library, saved styles, palettes, the
dashboard's trash). What can't, such as a share link or a page deleted for good, asks first in place.

## Making room for the board

Everything around the board folds, and always leaves a visible way back in the same corner: the top left bar
keeps the way back to your boards, and opens by itself while the board is being named; the top right bar
(Alt+4) keeps who is here, the save state and the menu, which then holds Share and
Version history; the zoom controls (Alt+5) start folded, to undo, redo and the zoom, whose menu holds the rest; the properties panel (Alt+2)
leaves a tab at the edge. Trouble with saving is spelled out even when folded. Each device remembers
its choice. Phones have a small layout of their own and don't fold further.

The view controls and the toolbar stand in one grid, so neither can lie over the other. `dockLayout`
(`src/features/editor/toolbar.ts`) decides what fits: open view controls stack first, then labels go, then
tools move under More, pinned ones last. Select and More never leave.

## Your own toolbar

A right-click on the toolbar, *Customize toolbar…* under More, or the command palette opens the list of
tools over the toolbar, which follows each change at once. What is hidden is under More and keeps its key.
Shapes are kept with the star on them (F from the keyboard) and stand first in the picker. Everything
saves by itself and has a *Reset* with Undo, in the same place. See `docs/customization.md`.

## The properties panel

Only what does something is shown. What each kind of thing has is listed once, in `ABILITIES`
(`src/features/editor/capabilities.ts`), and a new kind doesn't compile until it has a line there. The panel, the
floating bar, the menus, the keys, the command palette and saved styles all ask it, and it is asked again when a
change is made, so nothing hidden can be applied another way. Several things show what they all have.

- **Shapes:** stroke colour, fill, weight, line style, opacity, corners, size and position.
- **Text, notes and text boxes:** text colour, size, typeface, formatting, alignment, line spacing.
- **Arrows and lines:** colour, weight, line style, arrowheads, path. An open line has no fill.
- **Pictures:** crop, replace, opacity, size and position, look and adjustments.

Nothing is folded away; order does the work: how it looks, its words, its size and place, effects, saved styles,
arranging, and last the actions, ending with *Save style…*. Something an older board has that its kind no longer
offers stays as it was drawn, with one action to remove it.

While words are selected in a text being written, the panel is titled *Selected words* and holds the
same controls in the same order: colour, then highlight, formatting and *Clear formatting*. The text stays
open and its words selected while you use it. Size and typeface are left out: the engine measures,
wraps and edits a text in one font, so they can't be true for some of its words.

A text has the same lines while it is written and after: Drawlith and the engine share one word wrap,
and the open editor gets a width at which the browser breaks the words there too. The theme's own ink
goes by what it looks like: *White* on a dark board, *Black* on a light one. What is stored is the same.

## Tokens

| Role | Light | Dark |
|---|---|---|
| `paper` page and dialog surface | `#ffffff` | `#1a1b20` |
| `paper-2` hover, wells, list stripes | `#f2f3f5` | `#24262c` |
| `rule` hairlines and control borders | `#dfe1e6` | `#33363e` |
| `text` | `#16181d` | `#eceef2` |
| `muted` secondary text (≥ 4.5:1) | `#5b616e` | `#a2a8b4` |
| `instrument` floating controls | `#16181d` | `#26282f` |
| `instrument-2` hover inside instruments | `#2b2e36` | `#33363e` |
| `on-instrument` text | `#f3f4f6` | `#eceef2` |
| `on-instrument-muted` | `#a7adb8` | `#a2a8b4` |
| `cobalt` you / selection | `#2b50ff` | `#7c93ff` |
| `cobalt-ink` text on cobalt | `#ffffff` | `#0d1020` |
| `danger` | `#d1342f` | `#ff8a80` |
| `ok` | `#1f8a4c` | `#6fd39a` |
| `table` the home page's surface, under sheets | `#f3f4f6` | `#131418` |
| `rule-strong` hovered borders | `#c4c8d0` | `#474b55` |
| `focus` keyboard ring; `on-instrument` on instruments | ink at 75% | same mix |
| `focus-edge` a text field being written in | ink at 60% | same mix |
| `note` sticky note paper (yellow) | `#ffec99` | same |

The board itself defaults to pure white; in dark mode that default is shown near-black (`dark-canvas.ts`).

## Type

Mona Sans (variable, OFL), one family with a width axis, and the width is the identity: page
titles and display lines are set **wide** (`wdth` 116, weight 620, tracking −0.03em), the
interface at normal width, the wordmark **condensed** (`wdth` 78, weight 760). Body text sits at
weight 430; Tailwind's semibold and medium are pulled to 580 and 520 because the face runs heavy
at small sizes. Instrument Sans, used before, read as generic at interface sizes.

| Use | Size / line | Weight |
|---|---|---|
| Page title (`display`) | 34 / 40, wide | 620 |
| Display line (continue, first board) | 26–28 / 32–34, wide | 620 |
| Dialog and section title | 20 / 26 | 600 |
| Panel heading, board name | 16 / 22 | 600 |
| Body and controls | 14 / 20 | 450–500 |
| Meta, labels, tray labels, keycaps | 13 / 18 | 500 |

Nothing in the interface is smaller than 13px. Labels are sentence case.

## Shape and space

4px grid. Radii by role: tray and dialogs 12px, popovers and menus 10px, buttons and inputs 8px,
swatches round, previews 6px. Instruments get one tight shadow (`0 1px 2px` + `0 8px 24px` at
low opacity), documents a hairline border; never both a heavy border and a heavy shadow.
Touch targets are at least 40px in the tray and 32px elsewhere on desktop, 44px on touch screens.

## Motion

Only in answer to an action. Instruments and popovers appear with a 140ms fade and 4px rise from
their anchor; the style bar fades in beside a selection and follows it without easing; dialogs
fade and scale from 0.98. No looping or decorative motion. `prefers-reduced-motion` turns it all
off.

## States

Hover: surface tint. Pressed: one step darker. Active tool or toggled option: cobalt fill.
A chosen option is filled (`cobalt-soft`, or a tick on colours and pictures), never outlined.
Keyboard focus: a 2px ring in the surface's own ink, offset 2px, or inside (`focus-inset`) where the
edge would be cut off. It is drawn in one place (`globals.css`), and only while the keyboard is in
use: `layout.tsx` notes whether a press or a key came last. Components add no focus styles. A text
field firms its border instead. No halos, glows or highlights on controls. Every pressable
element shows a pointer and disabled ones don't (global rule in `globals.css`); on the canvas the
engine's cursors stand (crosshair to draw, move, resize arrows, grab) except the text tool, which
shows an I-beam. Disabled: 40% opacity and no
pointer. Loading: what this device has is shown at once. Otherwise skeletons with the shape of the content, and for a board
an empty sheet in the theme's colour that says *Opening…* only after a wait; never spinners on whole pages.
Empty: say what this place is for and give the one action that fills it.

## Notes and shapes that fit their text

A sticky note is a 224px square of paper in one of six canvas fills (yellow, pink, blue, green,
orange, violet: the engine's own palette, so notes sit with everything else), 6px corners, no
stroke, and a faint contact shadow 3px below: no folded corner or curl. Text is Nunito 20 from
the top left. The note keeps its width and grows downwards as you write.

Text and the shape around it are two things (`src/features/editor/free-text.ts`). Writing in a shape
makes a text over its middle, wrapped to its width, that is selected, moved, styled, resized and
deleted on its own; being inside a shape never ties it. They act as one only when someone groups
them. What is one on purpose stays one: notes, text boxes, the label of an arrow, a use of a saved
component, and a text put in a shape with *Put text in shape* or *Put text in a box* in the context
menu. Texts tied by older boards, templates or pasted drawings are let go when a board that can be
edited shows them, once it has caught up with the server, and look the same. Every device makes that
change as the same revision, one that loses to any edit a person makes. While a text is written, the properties panel shows its
formatting.

A rectangle with a text put in it fits that text (`src/features/editor/autosize.ts`): it grows wider with
the longest line up to 480px, then wraps and grows taller, and shrinks back as text goes, never
below the size you drew. Widths come from canvas text metrics in the real font, the same way the
engine measures. Dragging a side fixes the width you chose (height still fits).

*Text fitting* in the properties panel, shown for any shape with a text put in it, has three modes.
*Auto* is the above. *Preserve* grows a shape by scaling it, so a circle stays a circle and a
hexagon regular; it is what circles, regular polygons, stars and hearts start with. *Fixed* never
changes the size: text wraps, and when there is too much it starts at the top and runs past the
bottom edge, whole and at its own size, and the panel says so. Text stays inside the outline, in the
largest level rectangle that fits it (`roomIn` in `shapes.ts`). Preserved shapes grow around their
middle. Shapes with text from before the modes existed behave as they did until one is chosen.

The setting is stored on the shape
(`customData.drawlithFit`), so it syncs, exports and undoes with the typing that caused it. Text
inside shapes has 12px padding (the engine's 5px is raised by `scripts/patch-excalidraw.mjs`).

## Shared controls

`src/ui` holds one of each: `Button`, `IconButton`, `Tipped` (a tooltip for a plain button), `Select`,
`Segmented`, `Switch`, `DropMenu`, `Tabs`, `Dialog`; tick boxes are styled in `globals.css`. Never the
browser's own `title`: a name that is cut off (`truncate`) shows whole in the same tooltip by itself, and
`data-tip` gives one to anything that is not a button (`tips.tsx`). In a menu a
switch means on or off and a tick means the one chosen. `Select` opens over everything and keeps its keys
to itself, so a letter that finds an option never picks a tool on the board.

Controls that move (`ColorInput`, `Slider`, `NumberField` in `chrome/panel-parts.tsx`) change the board at most
once a frame (`chrome/per-frame.ts`), and the end of the move, sent with `done`, is the one undo step. A move ends
before a click changes the selection, and when its popover closes or the page is left. Use these
rather than a bare `<input type="color">` or `range`.

A page that breaks shows `ErrorScreen` in the saved theme (`app/error.tsx`, `app/global-error.tsx`). React drops
what the first script put on `<html>` when it builds the page again, so `Look` in the root layout puts it back.

## Ink on the board

Default ink always reads on what it lies on: its box, note, the shape beneath it, its frame or the board. A
hatched fill counts as what shows between its lines. In
the dark theme a white board turns near-black and its ink light; the other backgrounds stay light and keep
dark ink. Only the drawing changes (`dark-canvas.ts`), never the stored colour, and a chosen colour is
drawn as chosen.

## Settings

Each group has at most one working preview (`src/app/settings/previews.tsx`), and a choice that can be
shown carries its picture. Previews use what the board uses: its colours in this theme, its grid and snap
distance, new things' styles and the toolbar's own fitting. Change one of those and the preview follows.
