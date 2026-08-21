/**
 * 채색 경계 정적장.
 *
 * 참조 구현의 경계 조건은 `y <= lead + wave[x] - resistance[y,x]*delay` 인데,
 * 이를 옮기면 `T[y,x] = y - wave[x] + resistance[y,x]*delay <= lead` 가 된다.
 * T 에는 시간 항이 없다 — 즉 이미지가 정해지면 결정되는 정적 장이다. 그래서 한 번만
 * 계산해 내보내고, 렌더 시점에는 스칼라 lead 하나와 비교하면 된다. 이것이 브라우저가
 * 영상처리를 전혀 하지 않아도 되는 이유다.
 */
import { blurReplicate, dilate } from "./morphology.js";

export interface WipeField {
  left: number;
  top: number;
  width: number;
  height: number;
  delayPx: number;
  sweep: number;
  tMin: number;
  tMax: number;
  /** 16비트로 양자화한 T. R=상위 바이트, G=하위 바이트로 담는다. */
  rgba: Uint8Array;
}

const clampInt = (v: number, lo: number, hi: number) =>
  Math.trunc(Math.min(hi, Math.max(lo, v)));

/** 이중 주파수 사인파 — 경계가 직선이 되지 않게 한다. */
function buildWave(width: number): Float32Array {
  const px1 = Math.max(24, width / 20);
  const px2 = Math.max(8, width / 72);
  const wave = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    wave[x] = Math.sin(x / px1) + 0.35 * Math.sin(x / px2 + 1.7);
  }
  return wave;
}

export function buildWipeField(
  ink: Uint8Array,
  allowed: Uint8Array,
  w: number,
  h: number,
  decay = 0.86,
  delayRatio = 0.04,
): WipeField | null {
  let top = h;
  let bottom = -1;
  let left = w;
  let right = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!allowed[y * w + x]) continue;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      if (x < left) left = x;
      if (x > right) right = x;
    }
  }
  if (bottom < 0) return null;

  const rw = right - left + 1;
  const rh = bottom - top + 1;

  // 잉크를 팽창·블러해 저항장을 만든다 — 선 주변에서 색이 늦게 번지게 하는 힘
  const inkCrop = new Uint8Array(rw * rh);
  const allowCrop = new Uint8Array(rw * rh);
  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      const si = (top + y) * w + (left + x);
      allowCrop[y * rw + x] = allowed[si];
      inkCrop[y * rw + x] = ink[si] && allowed[si] ? 255 : 0;
    }
  }

  let spread = clampInt(Math.floor(Math.min(rw, rh) / 32), 3, 17);
  if (spread % 2 === 0) spread = Math.max(3, spread - 1);
  const dilated = dilate(inkCrop, rw, rh, spread);

  let blurR = Math.max(1, Math.round(Math.min(rw, rh) / 220));
  if (blurR % 2 === 0) blurR += 1;
  const blurred = blurReplicate(
    { data: Float32Array.from(dilated), w: rw, h: rh },
    blurR,
  ).data;

  let peak = 0;
  for (const v of blurred) if (v > peak) peak = v;
  const res = new Float32Array(rw * rh);
  if (peak > 1e-6) for (let i = 0; i < res.length; i++) res[i] = blurred[i] / peak;

  // 아래로 갈수록 저항이 남는다 (위에서 내려오는 물감이 선에 걸린 흔적)
  for (let y = 1; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      const i = y * rw + x;
      const above = res[(y - 1) * rw + x] * decay;
      if (above > res[i]) res[i] = above;
    }
  }

  const wave = buildWave(rw);
  const delayPx = clampInt(rh * delayRatio, 12, 52);

  const T = new Float32Array(rw * rh);
  let tMin = Infinity;
  let tMax = -Infinity;
  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      const i = y * rw + x;
      const t = y - wave[x] + res[i] * delayPx;
      T[i] = t;
      if (t < tMin) tMin = t;
      if (t > tMax) tMax = t;
    }
  }

  const span = Math.max(1e-6, tMax - tMin);
  const rgba = new Uint8Array(rw * rh * 4);
  for (let i = 0, p = 0; i < T.length; i++, p += 4) {
    // 허용 마스크 밖은 절대 드러나지 않게 최대값으로 밀어둔다
    const q = allowCrop[i]
      ? Math.min(65535, Math.max(0, Math.round(((T[i] - tMin) / span) * 65535)))
      : 65535;
    rgba[p] = (q >> 8) & 0xff;
    rgba[p + 1] = q & 0xff;
    rgba[p + 2] = 0;
    rgba[p + 3] = 255;
  }

  return {
    left, top, width: rw, height: rh,
    delayPx, sweep: rh + 2 * delayPx,
    tMin, tMax, rgba,
  };
}
