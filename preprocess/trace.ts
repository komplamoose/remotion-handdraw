/**
 * 골격 → 순서 있는 폴리라인.
 *
 * 세선화 결과는 1픽셀 폭 픽셀 집합일 뿐이라 "어디서 시작해 어디로 갈지"가 없다.
 * 사람이 그리듯 보이려면 끝점에서 출발해 가장 곧게 이어지는 이웃으로 진행해야 한다.
 *
 * 소비 단위는 픽셀이 아니라 **간선**이다. 픽셀을 소비하면 분기점을 먼저 지나간 획이
 * 다른 획의 통행을 막아 짧은 토막이 생기고, 그 토막이 최소 길이 필터에 걸려 사라진다.
 * 간선 단위로 소비하면 분기점을 여러 획이 지날 수 있어 골격 전체가 정확히 한 번씩
 * 덮인다.
 */
import type { Pt } from "./polyline.js";

const DX = [0, 1, 1, 1, 0, -1, -1, -1];
const DY = [-1, -1, 0, 1, 1, 1, 0, -1];
const REV = [4, 5, 6, 7, 0, 1, 2, 3];

/**
 * 8-연결 골격에는 중복 간선이 있다. 대각선으로 이웃한 두 픽셀이 공통 직교 이웃을
 * 가지면, 그 대각선은 직교 두 걸음과 같은 곳을 잇는 잉여 경로다. 그대로 두면 추적이
 * 같은 자리를 두 번 훑어 길이가 부풀고(골격의 130% 이상) 잔조각이 쏟아진다.
 * 대각선 k 의 두 이웃 직교 방향은 k-1, k+1 이다.
 */
const isRedundantDiagonal = (
  skel: Uint8Array,
  w: number,
  h: number,
  x: number,
  y: number,
  k: number,
): boolean => {
  if (k % 2 === 0) return false; // 짝수 = 직교 방향
  for (const o of [(k + 7) % 8, (k + 1) % 8]) {
    const ox = x + DX[o];
    const oy = y + DY[o];
    if (ox < 0 || oy < 0 || ox >= w || oy >= h) continue;
    if (skel[oy * w + ox]) return true;
  }
  return false;
};

export function trace8(
  skel: Uint8Array,
  w: number,
  h: number,
  minPoints = 8,
): Pt[][] {
  // usedDir[i] 의 비트 k = 픽셀 i 에서 방향 k 로 가는 간선을 이미 썼다
  const usedDir = new Uint8Array(w * h);
  const degree = new Uint8Array(w * h);

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!skel[i]) continue;
      let d = 0;
      for (let k = 0; k < 8; k++) {
        if (!skel[(y + DY[k]) * w + (x + DX[k])]) continue;
        if (isRedundantDiagonal(skel, w, h, x, y, k)) continue;
        d++;
      }
      degree[i] = d;
    }
  }

  const strokes: Pt[][] = [];

  /** 남은 간선 중 현재 방향을 최대한 유지하는 것을 고른다. */
  const nextStep = (x: number, y: number, dirX: number, dirY: number) => {
    const i = y * w + x;
    let best = -1;
    let bestScore = -Infinity;
    for (let k = 0; k < 8; k++) {
      if (usedDir[i] & (1 << k)) continue;
      const nx = x + DX[k];
      const ny = y + DY[k];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (!skel[ny * w + nx]) continue;
      if (isRedundantDiagonal(skel, w, h, x, y, k)) continue;
      const len = Math.hypot(DX[k], DY[k]);
      const score =
        dirX === 0 && dirY === 0 ? -len : (DX[k] * dirX + DY[k] * dirY) / len;
      if (score > bestScore) {
        bestScore = score;
        best = k;
      }
    }
    return best;
  };

  const hasFreeEdge = (i: number) => {
    const x = i % w;
    const y = (i - x) / w;
    for (let k = 0; k < 8; k++) {
      if (usedDir[i] & (1 << k)) continue;
      const nx = x + DX[k];
      const ny = y + DY[k];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (!skel[ny * w + nx]) continue;
      if (isRedundantDiagonal(skel, w, h, x, y, k)) continue;
      return true;
    }
    return false;
  };

  const walk = (startIdx: number) => {
    const pts: Pt[] = [];
    let x = startIdx % w;
    let y = (startIdx - x) / w;
    let dirX = 0;
    let dirY = 0;
    pts.push([x, y]);

    for (;;) {
      const k = nextStep(x, y, dirX, dirY);
      if (k < 0) break;
      const i = y * w + x;
      const nx = x + DX[k];
      const ny = y + DY[k];
      const ni = ny * w + nx;
      // 간선을 양방향으로 소비한다
      usedDir[i] |= 1 << k;
      usedDir[ni] |= 1 << REV[k];
      dirX = DX[k];
      dirY = DY[k];
      x = nx;
      y = ny;
      pts.push([x, y]);
    }
    if (pts.length >= minPoints) strokes.push(pts);
  };

  // 1차: 끝점에서 출발 (펜을 자연스럽게 내리는 지점)
  for (let i = 0; i < skel.length; i++) {
    if (skel[i] && degree[i] === 1 && hasFreeEdge(i)) walk(i);
  }
  // 2차: 남은 간선 — 고리, 그리고 분기에서 시작하는 갈래
  for (let i = 0; i < skel.length; i++) {
    if (skel[i] && hasFreeEdge(i)) walk(i);
  }
  return strokes;
}
