/**
 * 잉크를 "주체" 단위로 묶는다.
 *
 * 손그림 효과는 사각형 영역 단위로 공개하므로, 어디까지가 한 덩어리인지 정해야 한다.
 * 연결요소를 그대로 쓰면 획 하나하나가 따로 잡히므로(사람 하나에서 수십 개),
 * 서로 가까운 요소를 반복 병합해 주체로 키운다. 큰 반경으로 팽창시키는 것보다
 * 훨씬 싸고 결과는 같다.
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  /** 이 상자 안의 잉크 픽셀 수. 작화 시간 배분에 쓴다. */
  ink: number;
}

const overlapsWithin = (a: Box, b: Box, gap: number) =>
  a.x - gap < b.x + b.width &&
  b.x - gap < a.x + a.width &&
  a.y - gap < b.y + b.height &&
  b.y - gap < a.y + a.height;

function mergeBox(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const right = Math.max(a.x + a.width, b.x + b.width);
  const bottom = Math.max(a.y + a.height, b.y + b.height);
  return { x, y, width: right - x, height: bottom - y, ink: a.ink + b.ink };
}

/** 8-이웃 연결요소의 경계 상자. */
function components(ink: Uint8Array, w: number, h: number): Box[] {
  const seen = new Uint8Array(w * h);
  const out: Box[] = [];
  const stack: number[] = [];

  for (let start = 0; start < ink.length; start++) {
    if (!ink[start] || seen[start]) continue;
    let minX = w, minY = h, maxX = -1, maxY = -1, count = 0;
    stack.length = 0;
    stack.push(start);
    seen[start] = 1;

    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      const y = (i - x) / w;
      count++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const ni = ny * w + nx;
          if (ink[ni] && !seen[ni]) {
            seen[ni] = 1;
            stack.push(ni);
          }
        }
      }
    }
    out.push({
      x: minX, y: minY,
      width: maxX - minX + 1, height: maxY - minY + 1,
      ink: count,
    });
  }
  return out;
}

/** 상자 안의 잉크를 세로 열 투영으로 다시 잰다. */
function tightBox(ink: Uint8Array, w: number, x0: number, x1: number, y0: number, y1: number): Box | null {
  let minX = x1, maxX = x0, minY = y1, maxY = y0, count = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!ink[y * w + x]) continue;
      count++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (count === 0) return null;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1, ink: count };
}

/**
 * 맞닿은 주체를 열 투영의 골짜기에서 자른다.
 *
 * 여백 기반 묶기는 주체 사이에 빈 공간이 있을 때만 통한다. 나란히 붙어 있는 그림에서는
 * 전부 한 덩어리가 되므로, 잉크가 가장 옅은 세로선을 찾아 나눈다. 완벽하지는 않지만
 * 한 덩어리를 그대로 두는 것보다 낫고, 사용자가 손으로 고칠 출발점이 된다.
 */
export function projectionSplit(
  ink: Uint8Array,
  w: number,
  box: Box,
  maxParts: number,
): Box[] {
  const x0 = box.x;
  const x1 = box.x + box.width - 1;
  const y0 = box.y;
  const y1 = box.y + box.height - 1;
  const bw = box.width;
  if (bw < 40 || maxParts < 2) return [box];

  const cols = new Float32Array(bw);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) if (ink[y * w + x]) cols[x - x0]++;
  }
  // 잡음을 눌러 국소 최소가 흔들리지 않게 한다
  const smoothR = Math.max(2, Math.round(bw / 200));
  const sm = new Float32Array(bw);
  for (let i = 0; i < bw; i++) {
    let acc = 0;
    let n = 0;
    for (let k = -smoothR; k <= smoothR; k++) {
      const j = i + k;
      if (j < 0 || j >= bw) continue;
      acc += cols[j];
      n++;
    }
    sm[i] = acc / n;
  }
  let mean = 0;
  for (const v of sm) mean += v;
  mean /= bw;

  // 골짜기 후보: 옅고, 국소 최소이며, 서로 멀리 떨어진 지점.
  // 임계값을 하나로 고정하면 얕은 골짜기(주체가 거의 맞닿은 경우)를 놓친다.
  // 요청한 개수가 찰 때까지 기준을 단계적으로 풀어 준다.
  const minGap = Math.floor(bw / (maxParts + 1));
  const half = Math.max(1, Math.floor(minGap / 2));
  const isLocalMin = (i: number) => {
    for (let k = Math.max(0, i - half); k < Math.min(bw, i + half + 1); k++) {
      if (sm[k] < sm[i]) return false;
    }
    return true;
  };

  let cuts: number[] = [];
  for (const factor of [0.4, 0.55, 0.7, 0.85]) {
    const cand: { i: number; v: number }[] = [];
    for (let i = minGap; i < bw - minGap; i++) {
      if (sm[i] < mean * factor && isLocalMin(i)) cand.push({ i, v: sm[i] });
    }
    cand.sort((a, b) => a.v - b.v);
    const picked: number[] = [];
    for (const c of cand) {
      if (picked.length >= maxParts - 1) break;
      if (picked.every((k) => Math.abs(k - c.i) >= minGap)) picked.push(c.i);
    }
    if (picked.length > cuts.length) cuts = picked;
    if (cuts.length >= maxParts - 1) break;
  }
  if (cuts.length === 0) return [box];
  cuts.sort((a, b) => a - b);

  const bounds = [0, ...cuts, bw];
  const parts: Box[] = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const b = tightBox(ink, w, x0 + bounds[i], x0 + bounds[i + 1] - 1, y0, y1);
    if (b) parts.push(b);
  }
  return parts.length >= 2 ? parts : [box];
}

export interface SegmentOptions {
  /** 이 거리 안의 요소는 같은 주체로 본다. 기본값은 긴 변의 2.5%. */
  gapPx?: number;
  /** 이보다 잉크가 적은 요소는 잡티로 보고 버린다. */
  minInk?: number;
  /** 최종 주체가 이보다 작으면 버린다. */
  minSize?: number;
  /** 상자에 둘 여유. */
  padding?: number;
  /** 이 개수를 넘으면 잉크가 많은 순으로 자른다. */
  maxRegions?: number;
  /**
   * 한 덩어리가 화면 대부분을 덮으면 열 투영 골짜기에서 쪼갠다.
   * 주체가 맞닿아 있어 여백으로 나눌 수 없는 그림을 위한 대비책.
   */
  splitWideRatio?: number;
}

export function segment(
  ink: Uint8Array,
  w: number,
  h: number,
  opts: SegmentOptions = {},
): Box[] {
  const gap = opts.gapPx ?? Math.round(Math.max(w, h) * 0.025);
  const minInk = opts.minInk ?? 12;
  const minSize = opts.minSize ?? Math.round(Math.max(w, h) * 0.02);
  const padding = opts.padding ?? Math.round(Math.max(w, h) * 0.008);
  const maxRegions = opts.maxRegions ?? 8;

  let boxes = components(ink, w, h).filter((b) => b.ink >= minInk);

  // 가까운 것끼리 반복 병합. 변화가 없을 때까지 돈다
  for (let changed = true; changed; ) {
    changed = false;
    outer: for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        if (overlapsWithin(boxes[i], boxes[j], gap)) {
          const merged = mergeBox(boxes[i], boxes[j]);
          boxes.splice(j, 1);
          boxes[i] = merged;
          changed = true;
          break outer;
        }
      }
    }
  }

  boxes = boxes.filter((b) => b.width >= minSize && b.height >= minSize);

  // 맞닿은 주체가 한 덩어리로 뭉친 경우 — 여백으로는 더 나눌 수 없으니 밀도로 나눈다
  const splitRatio = opts.splitWideRatio ?? 0.6;
  if (boxes.length === 1 && boxes[0].width > w * splitRatio) {
    const parts = projectionSplit(ink, w, boxes[0], maxRegions);
    if (parts.length > 1) boxes = parts;
  }

  boxes.sort((a, b) => b.ink - a.ink);
  if (boxes.length > maxRegions) boxes = boxes.slice(0, maxRegions);

  // 여유를 두되 캔버스를 넘지 않게
  return boxes.map((b) => {
    const x = Math.max(0, b.x - padding);
    const y = Math.max(0, b.y - padding);
    return {
      x, y,
      width: Math.min(w - x, b.width + padding * 2),
      height: Math.min(h - y, b.height + padding * 2),
      ink: b.ink,
    };
  });
}

/** 읽기 순서: 위에서 아래로, 같은 줄이면 왼쪽에서 오른쪽. */
export function readingOrder(boxes: Box[], rowTolerance: number): Box[] {
  return [...boxes].sort((a, b) => {
    const ay = a.y + a.height / 2;
    const by = b.y + b.height / 2;
    if (Math.abs(ay - by) > rowTolerance) return ay - by;
    return a.x - b.x;
  });
}
