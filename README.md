# remotion-handdraw

Animate **raster** line art being drawn by hand, in [Remotion](https://www.remotion.dev).

`@remotion/paths` already has [`evolvePath()`](https://www.remotion.dev/docs/paths/evolve-path)
for making a **vector** SVG path draw itself. This package is for everything that has no
path data to animate — scanned sketches, photographed drawings, and AI-generated
illustrations. It traces a skeleton through the artwork, walks a pen along it, and reveals
only the real ink pixels near the pen tip, so the paper is never touched until the line
arrives.

The expensive part runs once per image, not per frame, which is why rendering stays fast:
on an M-series Mac a 5.4-second 1080p clip renders in about 4 seconds.

> This is not an original technique. It is a Remotion rendering layer over a design by
> [@geeklee](https://github.com/geeklee), plus two classic published algorithms. See
> [ATTRIBUTION.md](./ATTRIBUTION.md) — it is specific about who did what, and worth
> reading before you assume this was ours.

## Install

```bash
npm i remotion-handdraw
```

Remotion is a peer dependency. **Remotion is not open source** — companies above its free
tier need their own Remotion licence. Installing this package does not grant one.

## Use

Describe the artwork once, prepare the assets once, then render as many times as you like.

### 1. Describe the artwork

You can write the annotation by hand (see [below](#the-annotation-file)), or start from a
generated draft:

```bash
npx remotion-handdraw annotate artwork.png --duration 5400
```

This finds the subjects in the image, gives each one a rectangle, and allocates drawing time
from the **actual length of the skeleton inside it** — a big rectangle with few lines is
drawn quickly, a dense one gets more time. Output goes to `artwork.annotation.json`.

```
주체 2개 (출력 1920x1080)
  region-01     111,  224    629x 527  골격  5839px  300~2735ms
  region-02    1160,  203    369x 410  골격  4713px  2935~4900ms
```

| Flag | |
|---|---|
| `--duration <ms>` | Scale everything to fit this total length |
| `--gap <px>` | Ink closer than this is treated as one subject (default: 2.5% of long edge) |
| `--max-regions <n>` | Keep only the n inkiest subjects (default 8) |
| `--out <file>` | Where to write |

**It orders regions by reading order, not by story.** A machine cannot know that the sun
should be drawn before the person waking up beneath it. Reordering `sequence` and `startMs`
to follow the narrative is the one edit that most improves how the result feels, and it is
left to you.

### 2. Prepare

```bash
npx remotion-handdraw prepare artwork.png artwork.annotation.json --out public/handdraw
```

This writes `strokes.json`, `color.png`, `ink-mask.png` and one `wipe-<id>.png` per region.
Re-run it only when the artwork or the annotation changes. It needs no Python, no OpenCV
and no native build step.

### 3. Render

```tsx
import { Composition, staticFile } from "remotion";
import { HandDraw, calculateHandDrawMetadata } from "remotion-handdraw";

export const Root = () => (
  <Composition
    id="Scene"
    component={HandDraw}
    calculateMetadata={calculateHandDrawMetadata}
    durationInFrames={1}  // placeholder — calculateMetadata fills these in
    fps={30}
    width={16}
    height={9}
    defaultProps={{
      src: staticFile("handdraw"),
      hand: staticFile("hand.png"),
    }}
  />
);
```

Duration, resolution and frame rate all come from the prepared assets, so there is nothing
to keep in sync by hand. A hand illustration is bundled at `node_modules/remotion-handdraw/hand.png`
— copy it into your `public/` folder, or leave `hand` unset to draw with no hand at all.

### Props

| Prop | Default | |
|---|---|---|
| `src` | required | Directory holding the prepared assets |
| `data` | fetched from `src` | Pass an imported `strokes.json` instead of fetching |
| `hand` | none | Pen/hand PNG. Omitted means no hand is drawn |
| `handHeightRatio` | `0.35` | Hand height as a fraction of composition height |
| `handTipAnchor` | `[0, 0]` | Where the nib sits inside the hand image, normalised |
| `canvasColor` | from assets | Paper colour |

## The annotation file

You describe which parts of the artwork get drawn, in what order, and when. Coordinates are
integer pixels in the source image's own coordinate system.

```json
{
  "canvas": { "width": 1664, "height": 936 },
  "sceneDurationMs": 5400,
  "elements": [
    {
      "id": "window",
      "sequence": 1,
      "region": { "x": 1161, "y": 204, "width": 368, "height": 408 },
      "reveal": { "startMs": 300, "durationMs": 1800, "protectedRegions": [] }
    }
  ]
}
```

Order regions by **what happens in the story**, not by where they sit on screen. A region's
drawable area is its rectangle minus every later region's rectangle minus its own
`protectedRegions`, so nothing appears before its turn. Regions in one scene are drawn one
after another — there is a single pen, so overlapping `startMs` values will not read as
concurrent.

Each region's time is split 2:1 between outlining and colouring.

## What the artwork needs

The drawing effect is only as good as the source image, and one requirement matters more
than the rest:

- **Leave clear empty space between subjects.** Regions are rectangles. Subjects that touch
  cannot be separated into regions, and the effect falls apart.
- Clean line art on a flat background. Soft pencil texture is fine; heavy gradients and
  photographic detail are not.
- No text anywhere in the image — letters trace into unreadable scribble.

## How it works

1. Adaptive threshold finds the ink.
2. [Zhang–Suen thinning](https://dl.acm.org/doi/10.1145/357994.358023) reduces it to a
   one-pixel skeleton.
3. The skeleton is traced into ordered polylines, preferring the straightest continuation,
   consuming **edges** rather than pixels so branches at junctions are never orphaned.
4. Polylines are resampled and smoothed with [Chaikin corner
   cutting](https://doi.org/10.1016/0146-664X(74)90028-8).
5. For colouring, the reveal condition is rewritten as a **time-invariant field**
   `T[y,x] = y − wave[x] + resistance[y,x]·delay`, tested against a single scalar per frame.
   That is what makes it cheap enough to precompute: colour appears to flow around the
   lines without the browser doing any image processing.

## Limitations

- `annotate` orders regions by reading order. Narrative order is a human edit.
- Regions are rectangles. `annotate` separates subjects by empty space, and falls back to
  cutting at the sparsest columns when they touch — but a boundary that exists only in
  *meaning* cannot be recovered from pixel density. Two figures that physically overlap
  will come out as one region, and splitting them is a judgement call you have to make.
  A vision model naming the subjects would be the way to close this gap; it is not in here.
- One image per composition; sequencing multiple scenes is left to Remotion's `<Series>`.
- Colouring approximates the original's contour wipe closely but not bit-exactly; measured
  difference against the reference implementation is under 1% mean absolute error per frame.

## Development

```bash
npm run build     # tsc
npm test          # node:test, no browser needed
npm run example   # Remotion studio on the bundled example
```

The preprocessing algorithms are covered by unit tests, including regression tests for two
bugs that were caught only by diffing output against a reference implementation: a
resampler that collapsed strokes to their endpoints, and 8-connected tracing that walked
redundant diagonal edges twice.

## Licence

MIT for the code and artwork in this package — see [LICENSE.md](./LICENSE.md). Remotion
itself is licensed separately.
