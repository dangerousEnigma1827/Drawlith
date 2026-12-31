# Third-party notices

## Excalidraw

Drawlith bundles `@excalidraw/excalidraw` (https://github.com/excalidraw/excalidraw).

```
MIT License

Copyright (c) 2020 Excalidraw

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Editor fonts

`public/fonts/` is copied from the Excalidraw package at build time (it is not stored in this
repository). The fonts keep the licences their authors publish them under: Virgil, Excalifont,
Nunito, Lilita One, Cascadia Code, Liberation Sans, Xiaolai and Assistant are open-source fonts
(mostly SIL Open Font License 1.1), and Comic Shanns is MIT-licensed.

`public/fonts/more/` is stored here: Abril Fatface, Bangers, Barlow Condensed, Caveat, Fraunces,
Josefin Sans, Lora and Pacifico, all under the SIL Open Font License 1.1 and taken unchanged from the
`@fontsource` packages. See `public/fonts/more/LICENSE.txt`.

### Interface fonts

The interface is set in Mona Sans and code in JetBrains Mono (both SIL Open Font License 1.1), served
through `next/font/google`.

## Tabler Icons

The icons in the library (`public/icons/tabler.json`) are from Tabler Icons (https://tabler.io/icons),
Copyright (c) 2020-2026 Paweł Kuna, under the MIT License. The terms are those printed above for
Excalidraw.

## Other dependencies

These are installed from npm and part of what the browser loads:

| Package | Licence |
| --- | --- |
| Next.js, React, supabase-js, jsPDF, points-on-path | MIT |
| Tiptap (`@tiptap/*`) and ProseMirror | MIT |
| Yjs, y-indexeddb, y-protocols | MIT |
| KaTeX | MIT; its fonts SIL Open Font License 1.1 |
| lowlight | MIT; highlight.js, which it uses, BSD-3-Clause |
| react-aria-components | Apache-2.0 |
| idb | ISC |

See each package in `node_modules` for its copyright notice and licence text.
