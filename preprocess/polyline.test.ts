import assert from "node:assert/strict";
import { test } from "node:test";
import { chaikin, dist, polylineLength, resample, type Pt } from "./polyline.js";

test("resample 은 직선 길이를 보존한다", () => {
  const line: Pt[] = [[0, 0], [100, 0]];
  const out = resample(line, 2.5);
  assert.ok(Math.abs(polylineLength(out) - 100) < 1e-6);
  assert.equal(out[0][0], 0);
  assert.equal(out[out.length - 1][0], 100);
});

test("resample 은 간격대로 점을 찍는다", () => {
  const out = resample([[0, 0], [10, 0]], 2.5);
  // 0, 2.5, 5, 7.5, 10 — 마지막은 끝점과 겹쳐 중복 추가되지 않는다
  assert.equal(out.length, 5);
  for (let i = 1; i < out.length; i++) {
    assert.ok(Math.abs(dist(out[i - 1], out[i]) - 2.5) < 1e-6);
  }
});

test("회귀: 짧은 구간이 이어진 경로가 양 끝점으로 붕괴하지 않는다", () => {
  // 골격 경로는 구간이 1~1.4px 인데 간격은 2.5px 이다. 이전 구간의 잉여 거리를
  // 다음 구간에 더하지 않으면 샘플이 거의 찍히지 않아 획이 두 점으로 무너진다.
  const staircase: Pt[] = [];
  for (let i = 0; i <= 100; i++) staircase.push([i, i % 2]);
  const out = resample(staircase, 2.5);
  assert.ok(out.length > 30, `점이 ${out.length}개뿐입니다 — 붕괴했습니다`);
  const before = polylineLength(staircase);
  const after = polylineLength(out);
  assert.ok(after > before * 0.6, `길이가 ${after}/${before} 로 줄었습니다`);
});

test("chaikin 은 코너를 깎아 길이를 약간 줄인다", () => {
  const corner: Pt[] = [[0, 0], [10, 0], [10, 10]];
  const out = chaikin(corner, 1);
  assert.ok(out.length > corner.length);
  assert.ok(polylineLength(out) < polylineLength(corner));
  // 양 끝은 유지된다
  assert.deepEqual(out[0], [0, 0]);
  assert.deepEqual(out[out.length - 1], [10, 10]);
});

test("chaikin 은 점이 부족하면 그대로 돌려준다", () => {
  const two: Pt[] = [[0, 0], [1, 1]];
  assert.deepEqual(chaikin(two, 1), two);
});
