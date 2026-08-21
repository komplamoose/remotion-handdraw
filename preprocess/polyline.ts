/** 폴리라인 유틸 — 재샘플링, 코너 컷 스무딩, 길이. */

export type Pt = [number, number];

export const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

export function polylineLength(pts: Pt[]): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
  return L;
}

/**
 * 일정 간격으로 다시 샘플링한다. 펜 진행 속도를 균일하게 만들기 위한 전처리.
 *
 * acc = 마지막으로 찍은 샘플 이후 이동한 거리. 구간을 넘어갈 때 남은 거리는 다음
 * 구간에 **더해야** 한다. 빼면 골격처럼 구간이 1~1.4px 인 경로에서 샘플이 거의
 * 찍히지 않아 획이 양 끝점으로 붕괴한다.
 */
export function resample(pts: Pt[], spacing: number): Pt[] {
  if (pts.length < 2 || spacing <= 0) return pts.slice();
  const out: Pt[] = [pts[0]];
  let acc = 0;

  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = dist(a, b);
    if (seg === 0) continue;
    let t = 0;
    while (acc + seg * (1 - t) >= spacing) {
      t += (spacing - acc) / seg;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      acc = 0;
    }
    acc += seg * (1 - t);
  }

  const last = pts[pts.length - 1];
  if (dist(out[out.length - 1], last) > 1e-6) out.push(last);
  return out;
}

/**
 * Chaikin 코너 컷 세분할 (열린 곡선 변형).
 * G. Chaikin, "An algorithm for high-speed curve generation",
 * Computer Graphics and Image Processing 3(4), 1974, pp. 346–349.
 * 골격 추적이 남기는 계단 모양을 부드럽게 만든다.
 */
export function chaikin(pts: Pt[], iterations = 1): Pt[] {
  let cur = pts;
  for (let it = 0; it < iterations; it++) {
    if (cur.length < 3) return cur;
    const next: Pt[] = [cur[0]];
    for (let i = 0; i < cur.length - 1; i++) {
      const p = cur[i];
      const q = cur[i + 1];
      next.push([0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]]);
      next.push([0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]]);
    }
    next.push(cur[cur.length - 1]);
    cur = next;
  }
  return cur;
}
