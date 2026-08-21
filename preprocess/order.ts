/**
 * 획 순서 결정.
 *
 * 획 집합만으로는 어느 것을 먼저 그릴지 정해지지 않는다. 펜은 한 자루이므로,
 * 방금 붓을 뗀 곳에서 가장 가까운 획을 다음에 집는 것이 가장 자연스럽다.
 * 필요하면 획을 뒤집어 가까운 쪽 끝에서 시작한다.
 */
import type { Pt } from "./polyline.js";
import { dist } from "./polyline.js";

export function orderStrokes(strokes: Pt[][]): Pt[][] {
  if (strokes.length <= 1) return strokes.slice();

  const remaining = strokes.map((s, i) => i);
  const out: Pt[][] = [];

  // 시작점: 좌상단에 가장 가까운 획 끝 (읽기 순서와 같은 방향으로 출발)
  let bestIdx = 0;
  let bestKey = Infinity;
  let bestRev = false;
  for (const i of remaining) {
    const s = strokes[i];
    for (const [pt, rev] of [
      [s[0], false],
      [s[s.length - 1], true],
    ] as [Pt, boolean][]) {
      const key = pt[0] + pt[1];
      if (key < bestKey) {
        bestKey = key;
        bestIdx = i;
        bestRev = rev;
      }
    }
  }

  let cur = take(bestIdx, bestRev);
  out.push(cur);
  let pen: Pt = cur[cur.length - 1];

  while (remaining.length) {
    let pick = -1;
    let pickRev = false;
    let pickDist = Infinity;
    for (const i of remaining) {
      const s = strokes[i];
      const dStart = dist(pen, s[0]);
      const dEnd = dist(pen, s[s.length - 1]);
      const d = Math.min(dStart, dEnd);
      if (d < pickDist) {
        pickDist = d;
        pick = i;
        pickRev = dEnd < dStart;
      }
    }
    cur = take(pick, pickRev);
    out.push(cur);
    pen = cur[cur.length - 1];
  }
  return out;

  function take(i: number, reverse: boolean): Pt[] {
    remaining.splice(remaining.indexOf(i), 1);
    const s = strokes[i];
    return reverse ? s.slice().reverse() : s.slice();
  }
}
