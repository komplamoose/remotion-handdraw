import assert from "node:assert/strict";
import { test } from "node:test";
import { trace8 } from "./trace.js";
import { polylineLength } from "./polyline.js";
import { zhangSuenThin } from "./thinning.js";

const w = 60, h = 40;

test("직선은 하나의 획으로 추적되고 모든 픽셀을 덮는다", () => {
  const m = new Uint8Array(w * h);
  for (let x = 5; x <= 54; x++) m[20 * w + x] = 1;
  const strokes = trace8(m, w, h, 8);
  assert.equal(strokes.length, 1);
  assert.equal(strokes[0].length, 50);
});

test("갈래가 있어도 조각이 버려지지 않는다", () => {
  // T 자: 가로 줄기 + 아래로 내려가는 가지
  const m = new Uint8Array(w * h);
  for (let x = 10; x <= 49; x++) m[15 * w + x] = 1;
  for (let y = 16; y <= 35; y++) m[y * w + 30] = 1;
  const strokes = trace8(m, w, h, 8);
  const covered = new Set<number>();
  for (const s of strokes) for (const [x, y] of s) covered.add(y * w + x);
  const total = m.reduce((a, b) => a + b, 0);
  assert.equal(covered.size, total, "덮지 못한 골격 픽셀이 있습니다");
});

test("간선을 두 번 훑지 않는다", () => {
  // 간선 단위 소비의 핵심 불변식. 픽셀 단위로 소비하면 분기에서 조각이 생기고,
  // 반대로 중복 간선을 정리하지 않으면 같은 자리를 두 번 지난다.
  // ("추적 길이 ≈ 픽셀 수" 는 축에 정렬된 그림에서만 성립하므로 불변식이 아니다 —
  //  순수 45° 선은 픽셀당 √2 이라 136% 가 정상이다.)
  const m = new Uint8Array(w * h);
  for (let x = 10; x <= 49; x++) m[15 * w + x] = 1;      // 가로 줄기
  for (let y = 16; y <= 35; y++) m[y * w + 30] = 1;      // 아래 가지
  for (let i = 1; i <= 10; i++) m[(15 + i) * w + (30 + i)] = 1; // 대각 가지
  const skel = zhangSuenThin(m, w, h);
  const strokes = trace8(skel, w, h, 0);

  const seen = new Set<string>();
  for (const s of strokes) {
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1][1] * w + s[i - 1][0];
      const b = s[i][1] * w + s[i][0];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      assert.ok(!seen.has(key), `간선 ${key} 를 두 번 훑았습니다`);
      seen.add(key);
    }
  }
  const covered = new Set<number>();
  for (const s of strokes) for (const [x, y] of s) covered.add(y * w + x);
  const total = skel.reduce((a, b) => a + b, 0);
  assert.equal(covered.size, total, "덮지 못한 골격 픽셀이 있습니다");
});

test("직교로 이을 수 있는 대각선은 쓰지 않는다", () => {
  // ㄱ 자 모서리: (10,10)-(11,10)-(11,11). (10,10)→(11,11) 대각선은 잉여다.
  const m = new Uint8Array(w * h);
  m[10 * w + 10] = 1;
  m[10 * w + 11] = 1;
  m[11 * w + 11] = 1;
  const strokes = trace8(m, w, h, 0);
  for (const s of strokes) {
    for (let i = 1; i < s.length; i++) {
      const dx = Math.abs(s[i][0] - s[i - 1][0]);
      const dy = Math.abs(s[i][1] - s[i - 1][1]);
      assert.ok(!(dx === 1 && dy === 1), "잉여 대각선을 사용했습니다");
    }
  }
});

test("최소 점수 미달 조각은 버린다", () => {
  const m = new Uint8Array(w * h);
  for (let x = 10; x <= 13; x++) m[20 * w + x] = 1; // 4픽셀
  assert.equal(trace8(m, w, h, 8).length, 0);
  assert.equal(trace8(m, w, h, 2).length, 1);
});
