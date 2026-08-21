import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { fetchHandDrawData, joinUrl } from "./load.js";
import type { HandDrawData, HandDrawElement, HandDrawProps } from "./types.js";

const DEFAULT_HAND_HEIGHT_RATIO = 0.35;

/** 시작과 끝이 느리고 중간이 빠른 사인 이징. */
const ease = (x: number) => (1 - Math.cos(Math.PI * x)) / 2;

/**
 * n개 샘플을 frames 프레임에 선형 매핑한다.
 * 호길이가 아니라 인덱스가 균등하다는 점이 중요하다 — 펜을 드는 지점도 인덱스
 * 하나를 소비하므로 그만큼 시간이 쓰이고, 그것이 작화 리듬을 만든다.
 */
const progressIndex = (n: number, frames: number, f: number) => {
  if (n === 0 || frames <= 0) return -1;
  if (frames === 1) return n - 1;
  return Math.round((f * (n - 1)) / (frames - 1));
};

interface Field {
  q: Uint16Array;
  w: number;
  h: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  image: ImageData;
}

interface Assets {
  data: HandDrawData;
  color: HTMLImageElement;
  inkMask: HTMLImageElement;
  hand: HTMLImageElement | null;
  fields: (Field | null)[];
}

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`이미지를 불러올 수 없습니다: ${url}`));
    img.src = url;
  });

/** 저항장 T 를 16비트로 복원해 캐시한다. 프레임마다 읽으면 낭비다. */
const readField = (img: HTMLImageElement, w: number, h: number): Field => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const cx = c.getContext("2d", { willReadFrequently: true })!;
  cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, w, h).data;
  const q = new Uint16Array(w * h);
  for (let p = 0, k = 0; k < q.length; k++, p += 4) {
    q[k] = (px[p] << 8) | px[p + 1];
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return {
    q, w, h, canvas,
    ctx: canvas.getContext("2d")!,
    image: new ImageData(w, h),
  };
};

export const HandDraw: React.FC<HandDrawProps> = ({
  src,
  data: dataProp,
  hand: handUrl,
  handHeightRatio = DEFAULT_HAND_HEIGHT_RATIO,
  handTipAnchor = [0, 0],
  canvasColor,
  className,
  style,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const released = useRef(false);
  const [assets, setAssets] = useState<Assets | null>(null);
  const [handle] = useState(() => delayRender("remotion-handdraw: 자산 로딩"));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const data = dataProp ?? (await fetchHandDrawData(src));
      const [color, inkMask, hand, ...wipes] = await Promise.all([
        loadImage(joinUrl(src, "color.png")),
        loadImage(joinUrl(src, "ink-mask.png")),
        handUrl ? loadImage(handUrl) : Promise.resolve(null),
        ...data.elements.map((el) =>
          el.wipe ? loadImage(joinUrl(src, `wipe-${el.id}.png`)) : Promise.resolve(null),
        ),
      ]);
      if (cancelled) return;
      const fields = data.elements.map((el, i) => {
        const img = wipes[i] as HTMLImageElement | null;
        return img && el.wipe ? readField(img, el.wipe.width, el.wipe.height) : null;
      });
      setAssets({ data, color, inkMask, hand: hand as HTMLImageElement | null, fields });
    })().catch((err) => {
      // delayRender 를 붙잡은 채 두면 렌더가 원인 없이 멈춘다. 핸들을 풀고 던진다.
      continueRender(handle);
      throw err;
    });
    return () => {
      cancelled = true;
    };
  }, [src, dataProp, handUrl, handle]);

  const scratch = useMemo(() => {
    if (typeof document === "undefined" || !assets) return null;
    const mk = () => {
      const c = document.createElement("canvas");
      c.width = assets.data.outW;
      c.height = assets.data.outH;
      return c;
    };
    return { mask: mk(), layer: mk() };
  }, [assets]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !assets || !scratch) return;
    const { data, color, inkMask, hand, fields } = assets;
    const ctx = canvas.getContext("2d")!;
    const maskCtx = scratch.mask.getContext("2d")!;
    const layerCtx = scratch.layer.getContext("2d")!;
    const W = data.outW;
    const H = data.outH;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = canvasColor ?? data.canvasHex;
    ctx.fillRect(0, 0, W, H);

    const last = data.elements[data.elements.length - 1];
    if (last && frame >= last.colorStartFrame + last.colorFrames) {
      // 응시 구간: 완성된 그림을 그대로 보여준다
      ctx.drawImage(color, 0, 0, W, H);
      return;
    }

    let tip: [number, number] | null = null;

    data.elements.forEach((el: HandDrawElement, ei: number) => {
      if (frame < el.inkStartFrame) return;
      const inkEnd = el.inkStartFrame + el.inkFrames;
      const colorEnd = el.colorStartFrame + el.colorFrames;

      // ── 기필: 획을 따라가며 잉크 픽셀만 드러낸다 ──
      const inkDone = frame >= inkEnd;
      const si = inkDone
        ? el.samples.length - 1
        : progressIndex(el.samples.length, el.inkFrames, frame - el.inkStartFrame);

      if (si >= 0) {
        maskCtx.setTransform(1, 0, 0, 1, 0, 0);
        maskCtx.globalCompositeOperation = "source-over";
        maskCtx.clearRect(0, 0, W, H);
        maskCtx.strokeStyle = "#fff";
        maskCtx.lineWidth = data.inkRevealThickness;
        maskCtx.lineCap = "round";
        maskCtx.lineJoin = "round";

        const lifts = new Set(el.penLifts);
        maskCtx.beginPath();
        for (let k = 0; k <= si; k++) {
          const p = el.samples[k];
          if (k === 0 || lifts.has(k)) maskCtx.moveTo(p[0], p[1]);
          else maskCtx.lineTo(p[0], p[1]);
        }
        if (si === 0) {
          maskCtx.lineTo(el.samples[0][0] + 0.01, el.samples[0][1]);
        }
        maskCtx.stroke();

        // 경로 형상 ∩ 실제 잉크 픽셀 — 종이는 건드리지 않는다
        maskCtx.globalCompositeOperation = "destination-in";
        maskCtx.drawImage(inkMask, 0, 0, W, H);

        layerCtx.setTransform(1, 0, 0, 1, 0, 0);
        layerCtx.globalCompositeOperation = "source-over";
        layerCtx.clearRect(0, 0, W, H);
        layerCtx.fillStyle = "#000";
        layerCtx.fillRect(0, 0, W, H);
        layerCtx.globalCompositeOperation = "destination-in";
        layerCtx.drawImage(scratch.mask, 0, 0);
        ctx.drawImage(scratch.layer, 0, 0);

        if (!inkDone) tip = el.samples[si];
      }

      // ── 채색: 저항장 T <= lead 인 픽셀만 원색을 복원한다 ──
      const field = fields[ei];
      if (frame >= el.colorStartFrame && el.wipe && field) {
        const wp = el.wipe;
        const fi = Math.min(frame - el.colorStartFrame, el.colorFrames - 1);
        const progress = el.colorFrames === 1 ? 1 : fi / (el.colorFrames - 1);
        const lead = ease(progress) * wp.sweep - wp.delayPx;
        const span = Math.max(1e-6, wp.tMax - wp.tMin);
        const qThresh = ((lead - wp.tMin) / span) * 65535;

        const out = field.image.data;
        for (let k = 0, p = 3; k < field.q.length; k++, p += 4) {
          out[p] = field.q[k] <= qThresh ? 255 : 0;
        }
        field.ctx.putImageData(field.image, 0, 0);

        layerCtx.setTransform(1, 0, 0, 1, 0, 0);
        layerCtx.globalCompositeOperation = "source-over";
        layerCtx.clearRect(0, 0, W, H);
        layerCtx.drawImage(color, 0, 0, W, H);
        layerCtx.globalCompositeOperation = "destination-in";
        layerCtx.drawImage(field.canvas, wp.left, wp.top);
        ctx.drawImage(scratch.layer, 0, 0);

        if (frame < colorEnd) {
          // 왕복 주기는 프레임 수에 고정한다. 채색 구간 길이에 비례시키면
          // 짧은 구간에서 펜이 초당 수십 번 튀어 눈이 어지럽다.
          const blocks = data.wipeBlocks;
          const lane = ease(((fi / blocks) * 2.0) % 1.0);
          const forward = Math.floor(fi / blocks) % 2 === 0;
          const cx = Math.max(0, Math.min(field.w - 1, Math.floor((forward ? lane : 1 - lane) * field.w)));
          let cy = 0;
          for (let y = field.h - 1; y >= 0; y--) {
            if (field.q[y * field.w + cx] <= qThresh) {
              cy = y;
              break;
            }
          }
          tip = [wp.left + cx, wp.top + cy];
        }
      }
    });

    if (tip && hand) {
      const hh = H * handHeightRatio;
      const hw = (hand.width / hand.height) * hh;
      ctx.drawImage(
        hand,
        tip[0] - hw * handTipAnchor[0],
        tip[1] - hh * handTipAnchor[1],
        hw,
        hh,
      );
    }
  }, [assets, scratch, frame, canvasColor, handHeightRatio, handTipAnchor]);

  useLayoutEffect(() => {
    if (!assets) return;
    draw();
    if (!released.current) {
      released.current = true;
      continueRender(handle);
    }
  }, [assets, draw, handle]);

  const paper = canvasColor ?? assets?.data.canvasHex ?? "#ffffff";

  return (
    <AbsoluteFill style={{ backgroundColor: paper, ...style }} className={className}>
      <canvas
        ref={canvasRef}
        width={assets?.data.outW ?? width}
        height={assets?.data.outH ?? height}
        style={{ width, height }}
      />
    </AbsoluteFill>
  );
};
