import assert from "node:assert/strict";
import { test } from "node:test";
import { readingOrder, segment, type Box } from "./segment.js";

const w = 400, h = 200;
const blank = () => new Uint8Array(w * h);
const rect = (m: Uint8Array, x0: number, y0: number, x1: number, y1: number) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m[y * w + x] = 1;
};

test("멀리 떨어진 두 덩어리는 두 영역으로 나뉜다", () => {
  const m = blank();
  rect(m, 20, 40, 80, 140);
  rect(m, 300, 40, 360, 140);
  const boxes = segment(m, w, h, { gapPx: 20, minSize: 10, padding: 0 });
  assert.equal(boxes.length, 2);
});

test("가까운 조각들은 하나의 주체로 합쳐진다", () => {
  const m = blank();
  // 팔다리처럼 조금씩 떨어진 조각들
  rect(m, 100, 40, 130, 70);
  rect(m, 140, 45, 165, 75);
  rect(m, 105, 85, 135, 115);
  const boxes = segment(m, w, h, { gapPx: 20, minSize: 10, padding: 0 });
  assert.equal(boxes.length, 1);
  assert.ok(boxes[0].width >= 65, `폭 ${boxes[0].width} — 전체를 감싸지 못했습니다`);
});

test("잡티는 버려진다", () => {
  const m = blank();
  rect(m, 20, 40, 80, 140);
  m[5 * w + 5] = 1; // 홀로 떨어진 한 픽셀
  const boxes = segment(m, w, h, { gapPx: 10, minSize: 10, padding: 0 });
  assert.equal(boxes.length, 1);
});

test("maxRegions 는 잉크가 많은 쪽을 남긴다", () => {
  const m = blank();
  rect(m, 10, 20, 60, 120);   // 큼
  rect(m, 150, 20, 175, 45);  // 중간
  rect(m, 300, 20, 315, 35);  // 작음
  const boxes = segment(m, w, h, { gapPx: 10, minSize: 10, padding: 0, maxRegions: 2 });
  assert.equal(boxes.length, 2);
  assert.ok(boxes.every((b) => b.x < 200), "작은 쪽이 남았습니다");
});

test("읽기 순서는 위에서 아래, 같은 줄이면 왼쪽부터", () => {
  const boxes: Box[] = [
    { x: 200, y: 10, width: 50, height: 50, ink: 1 },
    { x: 10, y: 12, width: 50, height: 50, ink: 1 },
    { x: 100, y: 300, width: 50, height: 50, ink: 1 },
  ];
  const sorted = readingOrder(boxes, 30);
  assert.deepEqual(sorted.map((b) => b.x), [10, 200, 100]);
});

test("맞닿은 주체는 열 투영 골짜기에서 쪼갠다", () => {
  // 여백이 없어 여백 기반 병합으로는 나눌 수 없는 배치
  const m = blank();
  rect(m, 20, 40, 180, 160);
  rect(m, 182, 40, 200, 160);   // 얇게 이어 붙은 목
  rect(m, 202, 40, 370, 160);
  const boxes = segment(m, w, h, { gapPx: 20, minSize: 10, padding: 0, maxRegions: 2 });
  assert.equal(boxes.length, 2, "골짜기에서 나누지 못했습니다");
});

test("투영 분할은 나눌 이유가 없으면 그대로 둔다", () => {
  const m = blank();
  rect(m, 20, 40, 370, 160);   // 균일한 한 덩어리
  const boxes = segment(m, w, h, { gapPx: 20, minSize: 10, padding: 0, maxRegions: 3 });
  assert.equal(boxes.length, 1);
});
