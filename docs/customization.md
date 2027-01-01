# Personal customization

What a person can make their own, where it is kept, and what is worth building next.

## Where a choice belongs

| Kind | Kept in | Follows | Examples |
|---|---|---|---|
| Preference | `Preferences` (`src/lib/preferences.ts`): this browser, then the account's metadata | the person | toolbar order, hidden and pinned tools, favourite shapes, theme, defaults for new shapes, workspace preset |
| Thing you made | `assets` table (`src/features/editor/assets.ts`): this device, then the server | the person | palettes, styles, text styles, components, templates |
| Arrangement | `drawlith:layout` in this browser (`layout.ts`) | the device | panels open, toolbar density, view controls folded |
| Board content | the scene and its `app_state` | everyone on the board | elements, background, grid, the board's palette |

The first three never enter a scene, its `app_state` or the realtime room, so nobody's interface changes
for a collaborator. A preference may decide what a *new* board starts with; from then on the board owns it.

**Rules for a new preference**

1. Add the field, its default and a line in `clean()`. `clean()` is the only gate: old, partial or broken
   copies come out valid, so no migration is needed.
2. Change it with `changePreferences({ … })` where it is used. It saves at once, sends one request at a
   time, and a change made offline is sent later instead of being replaced by the account's older copy.
3. Offer *Reset* in the same place, with Undo (`offerUndo`).
4. Keep it small. Account metadata is part of every session token. Ids and switches belong there; anything
   that grows (palettes, styles, presets with content) is an asset.

**How they travel.** What changed here is kept by field, for each person (`drawlith:prefs-pending:…`), until the
account has it, through a closed tab, no connection or an expired sign-in. Each exchange reads the account fresh, puts
those fields on top and sends the result, so two devices that changed different things keep both; for the
same field the last to connect wins. It runs on a change, on sign-in, when the connection returns and when
the tab is shown again. A guest's choices go into a new account, never over those of one that has its own.
The style of each kind of new thing is a field of its own.

Saved styles are assets: on this device at once, sent when there is a connection. What other devices saved is
looked for when styles are shown, when you come back to the window, and every 30 seconds while they are on
the screen: first only ids and times, then what is new. Tabs of one browser tell each other. Every change
starts from what is stored, so two tabs never undo each other. A push from the server would be faster but
needs a realtime policy for a person's own channel, which is a migration.

## What is built on this

**Workspace presets** (`workspaces.ts`). *Set up for* at the top of *Customize toolbar*, and in Settings: Standard,
Notes, Diagrams, Mathematics, Computer science. Each sets the order, hidden and pinned tools, favourite shapes and first
shape, never the board. Your own arrangement is kept as `ownWorkspace` and offered as *Your own*, so trying
one costs nothing. *Reset* also takes back favourites that a preset put there, but not yours.

**What a style is for** (`look.ts`, `SavedStyles` in `style-roller.tsx`). Shapes, lines, drawings and text have styles of
their own, and the panel offers those that fit what is selected. A style saved before that was noted is placed by what
it holds (`familiesOf`); one that could be from several is offered for each, and what is stored never changes.

**Text styles.** A text style is a saved style without a shape: the same assets, storage and action. They are offered for
a selected text, one being written and the next one. Picked before writing, the pen carries size, typeface, colour and alignment, and the line spacing and
effects go on as the writing starts (`restOf`). Either way it is one step to undo.

**Defaults for new things** (`new-styles.ts`). *Use for new shapes* among a selection's actions, or on the
bar while a tool is in hand. Shapes, lines, drawings and text are apart, so a red box never makes red words.
The whole style is kept, so a setting changed later leaves it alone; kinds without one follow Settings. The
same place resets it, and so does Settings, which says which kinds have a style of their own. Gradients, shadows
and exact corner sizes are not carried over: *Save style* keeps those. Notes and text boxes keep their own look.

## The rest, evaluated

| Feature | Today | Missing | Value | Cost | Advice |
|---|---|---|---|---|---|
| Colour palettes | Six palettes and your own, chosen for a board | A preferred palette for new boards | Medium | Small | **Next** |
| Grid and background | Defaults in Settings, changes per board | Ruled and dotted paper | Medium for handwriting and maths | Medium: the engine draws only a square grid; it must also export | Later, if asked for |
| Keyboard shortcuts | Fixed keys | Choosing your own | Low: few change them | Large | Wait |
| Toolbar position | Bottom; hide, labels, order | Left or right side | Low to medium | Large | Wait |

**Keyboard shortcuts.** Keys are taken in three places: the engine, the board's own handler and the text
editors. What each is called and its keys are in one table (`chrome/tools.ts`, `chrome/actions.ts`) that tooltips,
menus, the palette and the shortcuts dialog read; the handlers don't yet. Next: read the keys there too, store only
the differences, refuse browser and engine conflicts, and offer a reset.

**Toolbar position.** A side toolbar competes with the outline (left) and properties (right), and every
popover, the style bar and phones assume the bottom. `dockLayout` is the place to extend.
