import assert from "node:assert/strict";
import { test } from "node:test";
import { zhangSuenThin } from "./thinning.js";

const make = (w: number, h: number, fill: (x: number, y: number) => boolean) => {
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = fill(x, y) ? 1 : 0;
  return m;
};
const count = (m: Uint8Array) => m.reduce((a, b) => a + b, 0);

test("굵은 막대는 1픽셀 폭 선으로 줄어든다", () => {
  const w = 40, h = 20;
  // y 6..13 (8px 두께), x 5..34
  const bar = make(w, h, (x, y) => x >= 5 && x <= 34 && y >= 6 && y <= 13);
  const skel = zhangSuenThin(bar, w, h);
  assert.ok(count(skel) < count(bar) / 4, "충분히 얇아지지 않았습니다");
  // 각 열에 남는 픽셀이 많아야 2개
  for (let x = 8; x <= 31; x++) {
    let c = 0;
    for (let y = 0; y < h; y++) if (skel[y * w + x]) c++;
    assert.ok(c <= 2, `x=${x} 열에 ${c}개가 남았습니다`);
  }
});

test("이미 1픽셀인 선은 그대로 남는다", () => {
  const w = 30, h = 10;
  const line = make(w, h, (x, y) => y === 5 && x >= 3 && x <= 26);
  const skel = zhangSuenThin(line, w, h);
  assert.equal(count(skel), count(line));
});

test("빈 입력은 빈 출력을 낸다", () => {
  const skel = zhangSuenThin(new Uint8Array(100), 10, 10);
  assert.equal(count(skel), 0);
});
