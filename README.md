# Oxberry

A local, zero-watermark launch-shot studio. Drop in a screenshot, frame it,
hide the sensitive parts, point at what matters, and export a clean image for
a README, a launch post or a slide.

Everything runs in your browser. Nothing is uploaded.

![A screenshot framed, redacted and annotated with Oxberry](docs/preview.webp)

**Live demo:** https://sear-x.github.io/oxberry/

## What it does

- **Frames:** plain card, macOS, Windows, browser window with an address pill, or a glass rim.
- **Backdrops:** solid colours, gradients and mesh presets, with optional grain, or transparent.
- **Layouts:** a single shot, desktop + phone side by side, or a before / after split.
- **Privacy:** blur, pixelate or solid boxes over anything that should not be seen.
- **Annotations:** numbered pins, curved arrows, text labels and a spotlight.
- **Export:** PNG or WebP at 1x or 2x, or copy straight to the clipboard.
- **Recipes:** every shot is a small JSON file you can save, share and render again.

## Quick start

You need [Node.js](https://nodejs.org) (LTS).

On Windows, double-click `preview.bat`. It installs the dependencies on the
first run and opens the studio in your browser.

On any platform:

```sh
npm install
npm run dev
```

Then open the address Vite prints, and paste, drop or choose a screenshot.
"Load Sample" gives you one to play with.

## Headless CLI

The same engine renders a recipe to an image without opening a window, which
is handy for scripts and CI.

```sh
npm run render -- examples/readme-preview.json --image src/studio/assets/sample-shot.svg -o docs/preview.webp
```

That exact command produced the image at the top of this page.

```
Usage:
  npm run render -- <recipe.json> --image <screenshot> [options]

Options:
  -i, --image <file>       Main screenshot (png, jpg, webp, svg). Required.
  -s, --secondary <file>   Second screenshot for Desktop + Phone or Before / After.
  -o, --out <file>         Output file (.png or .webp). Default: <recipe name>.<format>
      --format <png|webp>  Output format. Default: from --out, then the recipe.
      --scale <1|2>        Output scale. Default: from the recipe.
      --json               Print the result as JSON.
  -h, --help               Show this help.
```

To get a recipe, build a shot in the studio and use "Recipe JSON" in the top
bar. More examples live in `examples/`.

## Development

| Command             | What it does                                |
| ------------------- | ------------------------------------------- |
| `npm run dev`       | Start the studio with hot reload            |
| `npm run typecheck` | Type-check the core, studio, CLI and config |
| `npm test`          | Run the test suite                          |
| `npm run build`     | Build the studio into `dist/`               |
| `npm run build:cli` | Build the headless renderer into `dist-cli/` |

The code is split into `src/core` (the rendering engine, shared by both),
`src/studio` (the browser app) and `src/cli` (the headless renderer).
Pushes to `main` deploy the studio to GitHub Pages.

## License

[MIT](LICENSE)
