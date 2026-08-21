# Attribution

This package is **not an original invention**. It is a Remotion rendering layer built on
top of a technique designed by someone else, plus two classic published algorithms. This
file records exactly who contributed what, and is intentionally specific so that credit
lands where it belongs.

## The technique this package renders

**[srt-whiteboard-animation](https://github.com/geeklee/srt-whiteboard-animation)** —
MIT License, Copyright (c) 2026 江哥是老登啊 ([@geeklee](https://github.com/geeklee)).

That project is where the whole idea comes from. Specifically, these design decisions are
theirs, not ours:

- **Region mask orchestration.** Elements are revealed in narrative order; a region's
  *allowed mask* is its rectangle minus all later regions minus explicit protected
  regions, so nothing leaks before its turn.
- **The annotation schema.** `sequence` / `startMs` / `durationMs` / `protectedRegions`
  / `narrativeRole`, and the rule that ordering follows story events rather than screen
  position.
- **Splitting each region into ink then colour** at a 2:1 time weighting — outline first,
  colour restored after.
- **Revealing only real ink pixels near the pen path** rather than wiping rectangles.
  This is the single detail that makes the effect read as drawing rather than as a wipe.
- **The contour-aware colour wipe**: dilate and blur the ink to build a resistance field,
  decay it downward, and offset the reveal frontier by it, so colour appears to flow
  around the lines. Also the double-frequency sine wave that keeps the frontier from
  being a straight edge.
- **The visual specification** for source artwork: warm cream paper, dark grey sketch
  lines, tiny accents only, generous negative space, and no text anywhere in frame.

That project credits its skeleton stroke tracing as ported from a project it calls
`whiteboard-video-engine` (`preprocess.py`). We were unable to locate that project
publicly, so we cannot verify or extend that credit further — we pass it along as stated
upstream.

### On how this was reimplemented

To be precise rather than flattering to ourselves: the preprocessing stage here was
written independently in TypeScript, from the published algorithms cited below, and this
package does not copy or redistribute any upstream source. But it is **not** a clean-room
reimplementation — the upstream source was read while working out what the technique does,
and several numeric parameters were deliberately matched to it so that output could be
compared frame by frame against the original: stroke resample spacing, the ink threshold,
the adaptive-threshold window, the resistance decay rate, and the reveal delay ratio.

Parameter values are facts about a technique rather than creative expression, and no code
was carried across, so we believe this is a fair reimplementation. We would rather state
the lineage plainly than claim more independence than we have. The debt is one of design,
and it is a large one.

## Published algorithms

- **Zhang–Suen thinning.** T. Y. Zhang and C. Y. Suen, "A fast parallel algorithm for
  thinning digital patterns," *Communications of the ACM*, vol. 27, no. 3, pp. 236–239,
  March 1984. Used to reduce line art to a one-pixel-wide skeleton.
- **Chaikin corner cutting.** G. Chaikin, "An algorithm for high-speed curve generation,"
  *Computer Graphics and Image Processing*, vol. 3, no. 4, pp. 346–349, 1974. Used to
  smooth traced stroke polylines.

## Remotion

This package is a third-party library for **[Remotion](https://www.remotion.dev)**, and
follows Remotion's guidance for authoring libraries: Remotion is a `peerDependency` and
`devDependency`, never a `dependency`.

Remotion itself is **not** MIT licensed. Companies above Remotion's free-tier threshold
need their own Remotion licence — installing this package does not grant one, and does
not change what you owe them. See [Remotion's
licence](https://www.remotion.dev/docs/license).

`@remotion/paths` already provides
[`evolvePath()`](https://www.remotion.dev/docs/paths/evolve-path) for animating **vector**
SVG paths being drawn. This package exists for the **raster** case — photographs of
sketches, scanned line art, and AI-generated illustrations, none of which have path data
to animate. If your artwork is already vector, use `evolvePath()` instead; it is simpler
and has no build step.

## What is actually ours

For honesty in both directions, the contributions original to this package are:

- The Remotion rendering layer: compositing the reveal on canvas, frame-exact phase
  scheduling, and the pen overlay.
- The observation that the colour-wipe boundary condition can be rewritten as a
  **time-invariant static field**, `T[y,x] = y − wave[x] + resistance[y,x]·delay`, with
  the reveal test reduced to `T ≤ lead`. This is what allows the expensive part to be
  precomputed once per image instead of per frame, which is why rendering is fast enough
  to run in a browser.
- The preprocess-once / render-many asset pipeline built on that observation.
- A TypeScript reimplementation of the preprocessing stage with no Python or OpenCV
  dependency.
- The hand and pen artwork shipped with this package.

## Hand artwork

The pen and hand illustration bundled here was generated for this package and carries no
branding. The upstream project's hand asset is **not** redistributed here: its pen barrel
carries the upstream author's personal handle, which is their identity mark and not ours
to ship.
