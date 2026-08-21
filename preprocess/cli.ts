#!/usr/bin/env node
/**
 * remotion-handdraw annotate <이미지> [--out <파일>] [--duration <ms>]
 * remotion-handdraw prepare  <이미지> <주석.json> [--out <디렉터리>]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { build } from "./build.js";
import { annotate } from "./annotate.js";

const argv = process.argv.slice(2);
const cmd = argv[0];
const flag = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const positional = argv.slice(1).filter((a, i, arr) => !a.startsWith("--") && !(i > 0 && arr[i - 1].startsWith("--")));

const usage = `사용법:
  remotion-handdraw annotate <이미지> [--out 주석.json] [--duration <ms>] [--gap <px>] [--max-regions <n>]
  remotion-handdraw prepare  <이미지> <주석.json> [--out public/handdraw] [--cap-long-edge 1920]`;

if (cmd === "annotate") {
  const image = positional[0];
  if (!image) {
    console.error(usage);
    process.exit(1);
  }
  const out = flag("--out") ?? image.replace(/\.[^.]+$/, "") + ".annotation.json";
  const duration = flag("--duration");
  const gap = flag("--gap");
  const maxRegions = flag("--max-regions");
  const cap = flag("--cap-long-edge");

  const { annotation, warnings, debug } = await annotate(image, {
    ...(duration ? { totalMs: Number(duration) } : {}),
    ...(cap ? { capLongEdge: Number(cap) } : {}),
    segment: {
      ...(gap ? { gapPx: Number(gap) } : {}),
      ...(maxRegions ? { maxRegions: Number(maxRegions) } : {}),
    },
  });

  console.log(`주체 ${annotation.elements.length}개 (출력 ${debug.outW}x${debug.outH})`);
  annotation.elements.forEach((el: any, i: number) => {
    const r = el.region;
    console.log(
      `  ${el.id}  ${String(r.x).padStart(5)},${String(r.y).padStart(5)}  ` +
        `${String(r.width).padStart(5)}x${String(r.height).padStart(4)}  ` +
        `골격 ${String(debug.skeletonLengths[i]).padStart(5)}px  ` +
        `${el.reveal.startMs}~${el.reveal.startMs + el.reveal.durationMs}ms`,
    );
  });
  console.log(`  총 길이 ${annotation.sceneDurationMs}ms`);
  for (const w of warnings) console.warn(`  [주의] ${w}`);
  writeFileSync(out, JSON.stringify(annotation, null, 2) + "\n", "utf8");
  console.log(`[ok] ${out}`);
  console.log("  순서는 읽기 순서입니다. 이야기 순서가 다르면 sequence 와 startMs 를 고치세요.");
} else if (cmd === "prepare") {
  const [image, annotationPath] = positional;
  if (!image || !annotationPath) {
    console.error(usage);
    process.exit(1);
  }
  const outDir = flag("--out") ?? "public/handdraw";
  const cap = flag("--cap-long-edge");
  console.log(`전처리: ${image}`);
  await build(image, JSON.parse(readFileSync(annotationPath, "utf8")), outDir, {
    ...(cap ? { capLongEdge: Number(cap) } : {}),
  });
  console.log(`[ok] ${outDir}`);
} else {
  console.error(usage);
  process.exit(1);
}
