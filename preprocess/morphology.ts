/**
 * 형태학 연산과 적응 임계값.
 *
 * OpenCV 없이 순수 TypeScript 로 구현한다. 목적은 의존성 축소가 아니라, 사용자가
 * Python 과 네이티브 빌드 도구 없이 npx 한 줄로 쓸 수 있게 하는 것이다.
 */
import type { Gray } from "./image.js";

/** OpenCV getGaussianKernel 의 기본 시그마 규칙. */
export function defaultSigma(ksize: number): number {
  return 0.3 * ((ksize - 1) * 0.5 - 1) + 0.8;
}

export function gaussianKernel(ksize: number, sigma?: number): Float32Array {
  const s = sigma ?? defaultSigma(ksize);
  const half = (ksize - 1) / 2;
  const k = new Float32Array(ksize);
  let sum = 0;
  for (let i = 0; i < ksize; i++) {
    const x = i - half;
    k[i] = Math.exp(-(x * x) / (2 * s * s));
    sum += k[i];
  }
  for (let i = 0; i < ksize; i++) k[i] /= sum;
  return k;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** 분리형 가우시안. 테두리는 BORDER_REPLICATE (OpenCV 기본과 동일). */
export function blurReplicate(src: Gray, ksize: number, sigma?: number): Gray {
  const { data, w, h } = src;
  const k = gaussianKernel(ksize, sigma);
  const half = (ksize - 1) / 2;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = 0; i < ksize; i++) {
        acc += k[i] * data[y * w + clamp(x + i - half, 0, w - 1)];
      }
      tmp[y * w + x] = acc;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = 0; i < ksize; i++) {
        acc += k[i] * tmp[clamp(y + i - half, 0, h - 1) * w + x];
      }
      out[y * w + x] = acc;
    }
  }
  return { data: out, w, h };
}

/**
 * 적응 임계값 (가우시안 가중 지역 평균).
 * OpenCV THRESH_BINARY: dst = src > (localMean - C) ? 255 : 0
 * 반환값은 0/255 이며, 잉크는 0 쪽이다.
 */
export function adaptiveThresholdGaussian(
  src: Gray,
  blockSize: number,
  C: number,
): Uint8Array {
  if (blockSize % 2 === 0 || blockSize < 3) {
    throw new Error(`blockSize 는 3 이상의 홀수여야 합니다: ${blockSize}`);
  }
  const mean = blurReplicate(src, blockSize);
  const out = new Uint8Array(src.w * src.h);
  for (let i = 0; i < out.length; i++) {
    // 참조 구현은 지역 평균을 8비트로 반올림해 담은 뒤 비교한다.
    // 이 반올림을 빼면 경계 픽셀이 어긋난다.
    const m = Math.min(255, Math.max(0, Math.round(mean.data[i])));
    out[i] = src.data[i] > m - C ? 255 : 0;
  }
  return out;
}

/** 타원형 구조요소. OpenCV getStructuringElement(MORPH_ELLIPSE) 와 같은 모양. */
export function ellipseKernel(size: number): Uint8Array {
  const k = new Uint8Array(size * size);
  const r = (size - 1) / 2;
  // OpenCV 는 각 행마다 타원 반폭을 정수로 구해 채운다
  for (let y = 0; y < size; y++) {
    const dy = y - r;
    let dx: number;
    if (Math.abs(dy) <= r) {
      dx = Math.floor(r * Math.sqrt(Math.max(0, 1 - (dy * dy) / (r * r))) + 0.5);
    } else {
      dx = 0;
    }
    for (let x = Math.round(r - dx); x <= Math.round(r + dx); x++) {
      if (x >= 0 && x < size) k[y * size + x] = 1;
    }
  }
  return k;
}

/** 이진 마스크 팽창. mask 는 0/255. */
export function dilate(
  mask: Uint8Array,
  w: number,
  h: number,
  size: number,
): Uint8Array {
  const k = ellipseKernel(size);
  const r = (size - 1) / 2;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let hit = 0;
      for (let ky = 0; ky < size && !hit; ky++) {
        const sy = y + ky - r;
        if (sy < 0 || sy >= h) continue;
        for (let kx = 0; kx < size; kx++) {
          if (!k[ky * size + kx]) continue;
          const sx = x + kx - r;
          if (sx < 0 || sx >= w) continue;
          if (mask[sy * w + sx]) {
            hit = 1;
            break;
          }
        }
      }
      out[y * w + x] = hit ? 255 : 0;
    }
  }
  return out;
}
