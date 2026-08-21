/**
 * 정적 자산 생성 — 이미지 하나당 한 번 돌린다.
 *
 * 골격 획, 잉크 마스크, 채색 저항장은 모두 이미지와 영역이 정해지면 결정된다.
 * 프레임마다 계산할 대상이 아니므로 여기서 한 번 뽑아 캐시한다.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadRGB, resizeArea, toGray, writeRGB, writeRGBA, type RGB } from "./image.js";
import { adaptiveThresholdGaussian } from "./morphology.js";
import { zhangSuenThin } from "./thinning.js";
import { trace8 } from "./trace.js";
import { orderStrokes } from "./order.js";
import { chaikin, polylineLength, resample, type Pt } from "./polyline.js";
import { buildWipeField } from "./resistance.js";

export interface Options {
  capLongEdge?: number;
  fps?: number;
  gridEdge?: number;
  blockSize?: number;
  adaptiveC?: number;
  inkThreshold?: number;
  strokeSpacing?: number;
  minStrokePoints?: number;
  inkRevealRadius?: number;
  inkWeight?: number;
  colorWeight?: number;
  wipeBlocks?: number;
  canvasHex?: string;
  matchBackground?: boolean;
  matchBgThreshold?: number;
}

const DEFAULTS: Required<Options> = {
  capLongEdge: 1920,
  fps: 60,
  gridEdge: 10,
  blockSize: 15,
  adaptiveC: 10,
  inkThreshold: 10,
  strokeSpacing: 2.5,
  minStrokePoints: 8,
  inkRevealRadius: 4,
  inkWeight: 2,
  colorWeight: 1,
  wipeBlocks: 18,
  canvasHex: "#F6F1E3",
  matchBackground: true,
  matchBgThreshold: 28,
};

const hexToRGB = (hex: string): [number, number, number] => {
  const v = parseInt(hex.replace("#", ""), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};

/** 원본 배경을 캔버스 색으로 물들인다. 안 하면 공개된 영역과 종이 사이에 이음선이 생긴다. */
function matchBackground(img: RGB, canvas: [number, number, number], tol: number): void {
  const { data, w, h } = img;
  const margin = Math.max(3, Math.floor(Math.min(w, h) / 50));
  const samples: number[][] = [[], [], []];
  const corners: [number, number][] = [
    [0, 0], [w - margin, 0], [0, h - margin], [w - margin, h - margin],
  ];
  for (const [cx, cy] of corners) {
    for (let y = cy; y < cy + margin; y++) {
      for (let x = cx; x < cx + margin; x++) {
        const i = (y * w + x) * 3;
        samples[0].push(data[i]);
        samples[1].push(data[i + 1]);
        samples[2].push(data[i + 2]);
      }
    }
  }
  const median = (a: number[]) => {
    a.sort((p, q) => p - q);
    return a[Math.floor(a.length / 2)];
  };
  const bg = [median(samples[0]), median(samples[1]), median(samples[2])];
  for (let i = 0; i < data.length; i += 3) {
    const d =
      Math.abs(data[i] - bg[0]) +
      Math.abs(data[i + 1] - bg[1]) +
      Math.abs(data[i + 2] - bg[2]);
    if (d < tol) {
      data[i] = canvas[0];
      data[i + 1] = canvas[1];
      data[i + 2] = canvas[2];
    }
  }
}

export async function build(
  imagePath: string,
  annotation: any,
  outDir: string,
  opts: Options = {},
) {
  const o = { ...DEFAULTS, ...opts };
  const src = await loadRGB(imagePath);

  const scale = o.capLongEdge / Math.max(src.w, src.h);
  const align = o.gridEdge % 2 === 0 ? o.gridEdge : o.gridEdge * 2;
  const ow = Math.max(align, Math.floor(Math.round(src.w * scale) / align) * align);
  const oh = Math.max(align, Math.floor(Math.round(src.h * scale) / align) * align);

  const resized = resizeArea(src, ow, oh);
  // 임계값은 물들이기 전 이미지에서 뽑는다 (참조 구현과 같은 순서)
  const thresh = adaptiveThresholdGaussian(toGray(resized), o.blockSize, o.adaptiveC);
  const ink = new Uint8Array(ow * oh);
  for (let i = 0; i < ink.length; i++) ink[i] = thresh[i] < o.inkThreshold ? 1 : 0;

  const canvasRGB = hexToRGB(o.canvasHex);
  if (o.matchBackground) matchBackground(resized, canvasRGB, o.matchBgThreshold);

  await mkdir(outDir, { recursive: true });
  await writeRGB(join(outDir, "color.png"), resized.data, ow, oh);

  const inkRGBA = new Uint8Array(ow * oh * 4);
  for (let i = 0, p = 0; i < ink.length; i++, p += 4) {
    inkRGBA[p] = 255; inkRGBA[p + 1] = 255; inkRGBA[p + 2] = 255;
    inkRGBA[p + 3] = ink[i] ? 255 : 0;
  }
  await writeRGBA(join(outDir, "ink-mask.png"), inkRGBA, ow, oh);

  const sx = ow / annotation.canvas.width;
  const sy = oh / annotation.canvas.height;
  const rect = (r: any) => [
    Math.max(0, Math.min(ow, Math.round(r.x * sx))),
    Math.max(0, Math.min(oh, Math.round(r.y * sy))),
    Math.max(0, Math.min(ow, Math.round((r.x + r.width) * sx))),
    Math.max(0, Math.min(oh, Math.round((r.y + r.height) * sy))),
  ] as const;

  // 참조 구현은 startMs 순으로 처리한다
  const els = [...annotation.elements].sort(
    (a: any, b: any) => a.reveal.startMs - b.reveal.startMs,
  );
  const weightSum = o.inkWeight + o.colorWeight;
  const msPerFrame = 1000 / o.fps;
  let curMs = 0;
  let curFrame = 0;
  const outElements: any[] = [];

  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    const { startMs, durationMs } = el.reveal;

    const staticN = Math.max(0, Math.round((startMs - curMs) / msPerFrame));
    curFrame += staticN;
    curMs += staticN * msPerFrame;

    const allowed = new Uint8Array(ow * oh);
    const [x0, y0, x1, y1] = rect(el.region);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) allowed[y * ow + x] = 1;
    for (const later of els.slice(i + 1)) {
      const [a, b, c, d] = rect(later.region);
      for (let y = b; y < d; y++) for (let x = a; x < c; x++) allowed[y * ow + x] = 0;
    }
    for (const prot of el.reveal.protectedRegions ?? []) {
      const [a, b, c, d] = rect(prot);
      for (let y = b; y < d; y++) for (let x = a; x < c; x++) allowed[y * ow + x] = 0;
    }

    const regionInk = new Uint8Array(ow * oh);
    for (let k = 0; k < regionInk.length; k++) regionInk[k] = ink[k] & allowed[k];

    const skel = zhangSuenThin(regionInk, ow, oh);
    const raw = trace8(skel, ow, oh, o.minStrokePoints);
    const processed: Pt[][] = [];
    for (const s of raw) {
      let pts = resample(s, o.strokeSpacing);
      pts = chaikin(pts, 1);
      pts = resample(pts, o.strokeSpacing);
      if (pts.length >= 2 && polylineLength(pts) > 2.0) {
        processed.push(pts.map((p) => [Math.round(p[0]), Math.round(p[1])] as Pt));
      }
    }
    const strokes = orderStrokes(processed);

    const samples: Pt[] = [];
    const penLifts: number[] = [];
    for (let si = 0; si < strokes.length; si++) {
      if (si > 0) penLifts.push(samples.length);
      samples.push(...strokes[si]);
    }

    const inkFrames = Math.max(1, Math.round((durationMs * o.inkWeight / weightSum) * o.fps / 1000));
    const colorFrames = Math.max(1, Math.round((durationMs * o.colorWeight / weightSum) * o.fps / 1000));

    const wipe = buildWipeField(ink, allowed, ow, oh);
    if (wipe) {
      await writeRGBA(join(outDir, `wipe-${el.id}.png`), wipe.rgba, wipe.width, wipe.height);
    }

    console.log(
      `  [${el.sequence}] ${String(el.id).padEnd(14)} 획 ${String(strokes.length).padStart(3)}  ` +
      `샘플 ${String(samples.length).padStart(5)}  총길이 ${strokes.reduce((a, s) => a + polylineLength(s), 0).toFixed(1).padStart(8)}px  ` +
      `ink ${inkFrames}f + color ${colorFrames}f  (프레임 ${curFrame}~${curFrame + inkFrames + colorFrames - 1})`,
    );

    outElements.push({
      id: el.id,
      sequence: el.sequence,
      inkStartFrame: curFrame,
      inkFrames,
      colorStartFrame: curFrame + inkFrames,
      colorFrames,
      samples,
      penLifts,
      wipe: wipe && {
        left: wipe.left, top: wipe.top, width: wipe.width, height: wipe.height,
        delayPx: wipe.delayPx, sweep: wipe.sweep, tMin: wipe.tMin, tMax: wipe.tMax,
      },
    });

    curFrame += inkFrames + colorFrames;
    curMs += (inkFrames + colorFrames) * msPerFrame;
  }

  const gazeUntil = Math.max(annotation.sceneDurationMs ?? 0, curMs + 500);
  const totalFrames = curFrame + Math.max(0, Math.round((gazeUntil - curMs) / msPerFrame));

  const payload = {
    outW: ow, outH: oh, fps: o.fps,
    totalFrames,
    canvasHex: o.canvasHex,
    inkRevealThickness: o.inkRevealRadius * 2 + 1,
    wipeBlocks: o.wipeBlocks,
    elements: outElements,
  };
  await writeFile(join(outDir, "strokes.json"), JSON.stringify(payload), "utf8");
  console.log(`  총 프레임 ${totalFrames}`);
  return payload;
}
