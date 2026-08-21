import assert from "node:assert/strict";
import { test } from "node:test";
import { adaptiveThresholdGaussian, defaultSigma, dilate, ellipseKernel, gaussianKernel } from "./morphology.js";

test("가우시안 커널은 합이 1이고 대칭이다", () => {
  for (const k of [3, 5, 15]) {
    const g = gaussianKernel(k);
    const sum = g.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1) < 1e-6, `k=${k} 합 ${sum}`);
    for (let i = 0; i < k; i++) {
      assert.ok(Math.abs(g[i] - g[k - 1 - i]) < 1e-6);
    }
  }
});

test("기본 시그마는 참조 규칙과 같다", () => {
  assert.ok(Math.abs(defaultSigma(15) - 2.6) < 1e-9);
});

test("타원 커널은 가운데가 가장 넓다", () => {
  const size = 9;
  const k = ellipseKernel(size);
  const rowWidth = (y: number) => {
    let c = 0;
    for (let x = 0; x < size; x++) c += k[y * size + x];
    return c;
  };
  assert.equal(rowWidth(4), size);
  assert.ok(rowWidth(0) < rowWidth(4));
  assert.equal(rowWidth(0), rowWidth(size - 1));
});

test("팽창은 영역을 넓히되 빈 입력은 그대로 둔다", () => {
  const w = 20, h = 20;
  const m = new Uint8Array(w * h);
  m[10 * w + 10] = 255;
  const d = dilate(m, w, h, 5);
  const n = d.reduce((a, b) => a + (b ? 1 : 0), 0);
  assert.ok(n > 1 && n <= 25);
  assert.equal(dilate(new Uint8Array(w * h), w, h, 5).reduce((a, b) => a + b, 0), 0);
});

test("적응 임계값은 평활한 배경에서 어두운 얼룩만 잡는다", () => {
  const w = 40, h = 40;
  const data = new Float32Array(w * h).fill(240);
  for (let y = 18; y <= 21; y++) for (let x = 18; x <= 21; x++) data[y * w + x] = 30;
  const th = adaptiveThresholdGaussian({ data, w, h }, 15, 10);
  assert.equal(th[20 * w + 20], 0, "얼룩을 잉크로 잡지 못했습니다");
  assert.equal(th[2 * w + 2], 255, "배경을 잉크로 오인했습니다");
});

test("적응 임계값은 짝수 블록을 거부한다", () => {
  const data = new Float32Array(16).fill(200);
  assert.throws(() => adaptiveThresholdGaussian({ data, w: 4, h: 4 }, 4, 10));
});
