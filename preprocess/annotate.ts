/**
 * 주석 파일 자동 생성.
 *
 * 손으로 픽셀 좌표를 적는 것이 이 도구의 가장 큰 진입 장벽이므로, 그림에서 주체를
 * 찾아 초안을 만들어 준다.
 *
 * 작화 시간은 상자 크기로 어림하지 않는다. 상자가 커도 선이 적으면 금방 그려지기
 * 때문이다. 대신 영역마다 실제 골격을 뽑아 그 길이에서 시간을 낸다. 측정해 보면
 * 최종 획 길이는 골격 픽셀 수의 약 1.0배라서 좋은 대리값이 된다.
 *
 * 서사 순서는 기계가 알 수 없다. 읽기 순서로 초안을 내고, 이야기 순서로 바꾸는 것은
 * 사람의 몫으로 남긴다 — 그 편집이 이 효과의 품질을 가장 크게 좌우한다.
 */
import { loadRGB, resizeArea, toGray } from "./image.js";
import { adaptiveThresholdGaussian } from "./morphology.js";
import { readingOrder, segment, type Box, type SegmentOptions } from "./segment.js";
import { zhangSuenThin } from "./thinning.js";

export interface AnnotateOptions {
  capLongEdge?: number;
  blockSize?: number;
  adaptiveC?: number;
  inkThreshold?: number;
  /** 초당 몇 픽셀을 그리는가. 시간 배분의 기준. */
  pxPerSecond?: number;
  /** 영역 사이 숨 고르기. */
  breathMs?: number;
  /** 첫 획이 들어오기까지의 여백. */
  leadInMs?: number;
  /** 마지막 획 뒤 완성 화면을 보여주는 시간. */
  tailMs?: number;
  /** 영역 하나의 최소 시간. 너무 짧으면 획이 튄다. */
  minRegionMs?: number;
  /** 지정하면 전체 길이를 여기에 맞춰 비례 조정한다. */
  totalMs?: number;
  segment?: SegmentOptions;
}

const DEFAULTS = {
  capLongEdge: 1920,
  blockSize: 15,
  adaptiveC: 10,
  inkThreshold: 10,
  pxPerSecond: 150,
  breathMs: 200,
  leadInMs: 300,
  tailMs: 500,
  minRegionMs: 600,
};

export interface AnnotateResult {
  annotation: any;
  warnings: string[];
  /** 검사용: 출력 좌표계에서의 상자와 골격 길이. */
  debug: { boxes: Box[]; skeletonLengths: number[]; outW: number; outH: number };
}

export async function annotate(
  imagePath: string,
  opts: AnnotateOptions = {},
): Promise<AnnotateResult> {
  const o = { ...DEFAULTS, ...opts };
  const src = await loadRGB(imagePath);
  const scale = o.capLongEdge / Math.max(src.w, src.h);
  const ow = Math.max(10, Math.floor(Math.round(src.w * scale) / 10) * 10);
  const oh = Math.max(10, Math.floor(Math.round(src.h * scale) / 10) * 10);

  const thresh = adaptiveThresholdGaussian(toGray(resizeArea(src, ow, oh)), o.blockSize, o.adaptiveC);
  const ink = new Uint8Array(ow * oh);
  for (let i = 0; i < ink.length; i++) ink[i] = thresh[i] < o.inkThreshold ? 1 : 0;

  const warnings: string[] = [];
  let boxes = segment(ink, ow, oh, o.segment);
  if (boxes.length === 0) {
    warnings.push("주체를 찾지 못했습니다. 선이 너무 옅거나 배경이 복잡할 수 있습니다.");
  }
  boxes = readingOrder(boxes, Math.round(oh * 0.15));

  // 영역별 골격 길이 → 작화 시간
  const lengths = boxes.map((b) => {
    const region = new Uint8Array(ow * oh);
    for (let y = b.y; y < b.y + b.height; y++) {
      for (let x = b.x; x < b.x + b.width; x++) {
        const i = y * ow + x;
        if (ink[i]) region[i] = 1;
      }
    }
    const skel = zhangSuenThin(region, ow, oh);
    let n = 0;
    for (const v of skel) n += v;
    return n;
  });

  let durations = lengths.map((L) =>
    Math.max(o.minRegionMs, Math.round((L / o.pxPerSecond) * 1000)),
  );

  // 요청 길이에 맞춘다. 여백과 숨 고르기를 뺀 몫을 비례 배분
  if (o.totalMs) {
    const fixed = o.leadInMs + o.tailMs + o.breathMs * Math.max(0, boxes.length - 1);
    const budget = o.totalMs - fixed;
    const sum = durations.reduce((a, b) => a + b, 0);
    if (budget <= 0) {
      warnings.push(
        `--duration ${o.totalMs}ms 은 영역 ${boxes.length}개에 너무 짧습니다. 요청을 무시했습니다.`,
      );
    } else if (sum > 0) {
      durations = durations.map((d) => Math.max(1, Math.round((d / sum) * budget)));
    }
  }

  // 상자 겹침 자체는 오류가 아니다. 허용 마스크가 나중 영역을 자동으로 빼주므로,
  // 여백 때문에 생기는 몇 픽셀 겹침은 무해하다. 눈에 보일 만큼 클 때만 알린다.
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (ox <= 0 || oy <= 0) continue;
      const share = (ox * oy) / Math.min(a.width * a.height, b.width * b.height);
      if (share > 0.12) {
        warnings.push(
          `영역 ${i + 1} 과 ${j + 1} 이 ${Math.round(share * 100)}% 겹칩니다. ` +
            `겹친 부분은 나중 영역이 그리게 되니 상자를 손보는 편이 좋습니다.`,
        );
      }
    }
  }

  // 원본 좌표계로 되돌린다 (사람이 손으로 쓴 주석과 같은 기준)
  const inv = (v: number, s: number) => Math.round(v / s);
  const sx = ow / src.w;
  const sy = oh / src.h;

  let cursor = o.leadInMs;
  const elements = boxes.map((b, i) => {
    const startMs = cursor;
    const durationMs = durations[i];
    cursor = startMs + durationMs + o.breathMs;
    return {
      id: `region-${String(i + 1).padStart(2, "0")}`,
      label: `주체 ${i + 1}`,
      sequence: i + 1,
      region: {
        x: inv(b.x, sx),
        y: inv(b.y, sy),
        width: inv(b.width, sx),
        height: inv(b.height, sy),
      },
      reveal: { startMs, durationMs, protectedRegions: [] as unknown[] },
    };
  });

  const lastEnd = elements.length
    ? elements[elements.length - 1].reveal.startMs + elements[elements.length - 1].reveal.durationMs
    : 0;

  return {
    annotation: {
      canvas: { width: src.w, height: src.h },
      sceneDurationMs: lastEnd + o.tailMs,
      elements,
    },
    warnings,
    debug: { boxes, skeletonLengths: lengths, outW: ow, outH: oh },
  };
}
