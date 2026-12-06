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

### Interface font

The interface is set in Familjen Grotesk (SIL Open Font License 1.1), served through
`next/font/google`.

## Other dependencies

All other runtime dependencies (Next.js, React, supabase-js, idb, jsPDF, react-aria-components)
are installed from npm under their own licences (MIT or Apache-2.0); see each package in
`node_modules` for its licence text.
