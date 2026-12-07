# Oxberry -- Design System & Reference Guide (`DESIGN.md`)

---

## 1. Visual Reference Anchors (Inspect Before Writing CSS)

Read both screenshots in `_refs/` before designing or editing styles:
- `_refs/ref-cleanshot-dark.png` (CleanShot X Studio Mode): spacious deep charcoal center stage, quiet low-clutter framing, calm left/side controls, zero visual noise.
- `_refs/ref-screenstudio.png` (Screen Studio): structured right-hand style inspector with visual preset thumbnails, centered shot title + Undo/Redo + Presets + Export bar, and focus kept squarely on the canvas.

---

## 2. Core Design Principle ("Low Floor, High Ceiling")

Oxberry should feel like a calm, authoritative pro studio instrument—not a toy and not a 200-button cockpit:
- **Immediate clarity (Low Floor):** Opening the app drops you straight into the studio stage (zero marketing hero section). Pasting a screenshot, drawing a Privacy Blur box, and clicking Export PNG take seconds without hunting.
- **Instrument precision (High Ceiling):** Exact monospace readouts (`Output px`, `Zoom %`, `Est. KB`, `X / Y / W / H`, Padding/Radius px) and clean `.json` recipe inspection sit neatly in the right inspector and bottom status pill.
- **Your eye lands on the artwork first:** Panels stay quiet and recessed so the user's framed screenshot commands attention.

---

## 3. Exact Palette Tokens (Dark Studio Chrome)

Use strict neutral dark surfaces with restrained contrast:

- **Stage Void (canvas backdrop):** `#0B0C0E`
- **Panel Surface (top bar, inspector):** `#131519`
- **Control / Input Surface:** `#1B1E24`
- **Hover / Active Row Surface:** `#232730`
- **Structural 1px Hairline Border:** `#262A33`
- **Subtle Divider Hairline:** `#1D2027`
- **Primary Text:** `#ECEEF2`
- **Secondary / Label Text:** `#969CA8`
- **Muted / Hint Text:** `#666C78`
- **Primary Export Button Fill:** `#ECEEF2` with `#0E1014` ink (softened alabaster—never blinding `#FFFFFF` glare)
- **Single Surgical Active Accent:** `#4C8DFF` (used sparingly ONLY for active tool indicator, selection handles, and `:focus-visible` outline—never giant glowing gradients or rainbow pills)

---

## 4. Typography

- **UI Font:** **Plus Jakarta Sans** (or clean system fallback if offline, explicitly banning `Inter` and `Arial`).
- **Numeric / Technical Readout Font:** **JetBrains Mono** (used for dimensions, padding/radius values, blur coordinates, zoom %, estimated KB, and Recipe JSON).
- **Scale & Weight:**
  - Section kickers: `11px`, uppercase, `letter-spacing: 0.06em`, `#969CA8`, weight `600`.
  - Control labels & inputs: `12.5px`, `#ECEEF2` / `#969CA8`, tight `6px`–`8px` border radius.
  - Mono readouts: `12px`, `font-variant-numeric: tabular-nums` so numbers never jitter while dragging sliders.

---

## 5. Workspace Layout (100vh Fixed App Shell, Zero Clutter)

1. **Top Bar (`44px` height, `#131519`, `1px` bottom border `#262A33`):**
   - **Left:** Crisp inline SVG Oxberry mark + editable shot filename (`untitled-shot`).
   - **Center:** Nothing. The tools live in the stage dock (below) so the bar stays quiet and nothing collides down to a 900 px window; under 960 px the secondary buttons drop their labels, never the buttons themselves.
   - **Right:** `Undo` / `Redo` icon buttons (disabled until Milestone 2 or active command stack), `Recipe JSON` toggle, subtle ghost `Copy` button, and primary `#ECEEF2` `Export PNG` button.
2. **Center Stage (`flex: 1`, `#0B0C0E`):**
   - Optional subtle dot grid (`1px` muted dots at low opacity) with clean toggle.
   - Generous margin around the framed artwork so shadows breathe naturally.
   - **Clean Empty State:** Centered subtle target frame with concise prompt (`Paste Ctrl+V, drop a screenshot, or load a sample`) and two clean buttons (`Choose Image`, `Load Sample`).
   - **Floating Tool Dock:** Vertical dark-glass rail on the left edge of the stage, vertically centred: six icon-only `32px` buttons (`Select [V]`, `Blur [B]`, `Callout [C]`, `Arrow [A]`, `Text [T]`, `Spotlight [H]`). The active tool gets one surface step and the accent on its icon; hover or keyboard focus shows the tool name and its keycap beside the rail. Same glass as the readout pill (`#131519` at 86% + `14px` blur + `1px` `#262A33` border, `12px` radius).
   - **Floating Bottom Readout Pill:** Compact centered bar (same glass as the dock) showing the dot-grid toggle, `Zoom %` (`-` / `100%` / `+`), `Fit`, exact `W x H px`, and live `Est. KB`.
3. **Right Inspector (`288px` fixed width, `#131519`, `1px` left border `#262A33`):**
   - Single clean scrollable column divided by `1px` `#1D2027` hairlines (**NO nested double-boxed cards inside cards**). Spacing sits on a 4px grid: `16px` section padding, `32px` list rows, `8px` between a label and its control, `16px` between controls.
   - The Privacy Blur and Annotations lists are bounded: past six whole rows (`202px`) they scroll inside their own box and always rest on a whole row, so no row is cut in half; selecting an item on the stage scrolls its row into view. Both sections start folded on every visit and unfold by themselves when an item is drawn or selected, so a fresh session is not a wall of controls. `Output` stays pinned at the bottom; content scrolling up to it fades into the panel instead of being sliced by its top edge.
   - **Frame Section:** `Style` segmented switch (`None`, `macOS`, `Windows`, `Browser`, `Glass`; Windows is a flat Windows 11 title bar, light or dark to match the screenshot, with thin minimize / maximize / close marks at the right), an `Address` field shown only for `Browser`, a `Phone bezel` Off/On switch shown only when a phone-shaped shot is present, then the aspect ratio selector (`Auto`, `16:9`, `GitHub README`, `1:1`), plus clean slider + tabular-mono numeric readouts for `Padding`, `Radius`, and `Shadow`.
   - **Backdrop Section:** Compact grid of 6–8 restrained studio presets (graphite, slate, cool stone, subtle mesh, transparent checkerboard) + custom hex input. Since Milestone 3 the grid has two labelled rows: `Studio` (six rich mesh gradients: Midnight Aurora, Sunset Ember, Cobalt Studio, Emerald Mist, Warm Sand, Porcelain) above `Quiet` (the restrained presets), followed by a `Grain` slider (0-20%).
   - **Privacy Blur Section:** Empty hint when none selected (`Press B and drag over sensitive text`), or clean list of blur regions with `Strength` slider and `Delete` icon button (`×`). Each region has a `Blur` | `Pixelate` | `Solid` switch; `Strength` is hidden for `Solid`.
   - **Annotations Section:** List of pins, arrows, text labels and spotlights. Colour swatches use the six-colour note palette (Coral `#ff4d4f`, Electric Blue `#3b82f6`, Emerald `#10b981`, Violet `#8b5cf6`, Charcoal `#18181b`, White `#ffffff`). Text labels add a text field and a `Backing` switch (`None`, `Dark`, `Light`; new labels start at `None`, and choosing a backing switches text that would vanish into it, such as black on `Dark`, to the contrasting ink). The Text tool places a label on a click, or sizes it by dragging a box; spotlights add a `Dim` slider. Arrows and pins are flat shapes with a soft drop shadow only: no outlines, no rings.
   - **Output Section:** `Format` segmented switch (`PNG` | `WebP`) + `Scale` segmented switch (`1x` | `2x`).

---

## 6. Strict Anti-Slop Rules

- **Zero emojis and zero Unicode arrow/symbol glyphs** anywhere in the app UI, buttons, or tooltips—use crisp `1.5px`-stroke inline SVGs only.
- **No `:focus` ring flash after clicks:** Use `:focus-visible` exclusively so clicking buttons or sliders leaves zero sticky outlines.
- **No double-boxed panels:** Sections inside the right inspector sit directly on `#131519` separated by simple `1px` hairlines.
- **No `resize` grabbers on `<textarea>`** (such as inside the Recipe JSON viewer): set `resize: none`.
- **Clean custom scrollbars:** Slim dark scrollbar (`6px`) matching `#262A33` instead of bright Windows default scrollbars.
