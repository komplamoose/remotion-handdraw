import type { CSSProperties } from "react";

/** 전처리기(`remotion-handdraw prepare`)가 내보내는 strokes.json 의 형태. */
export interface HandDrawData {
  outW: number;
  outH: number;
  fps: number;
  totalFrames: number;
  canvasHex: string;
  /** 펜 경로 주변에서 잉크를 드러내는 획 두께 (px). */
  inkRevealThickness: number;
  /** 채색 단계 펜촉 왕복의 프레임 주기 기준값. */
  wipeBlocks: number;
  elements: HandDrawElement[];
}

export interface HandDrawElement {
  id: string;
  sequence: number;
  inkStartFrame: number;
  inkFrames: number;
  colorStartFrame: number;
  colorFrames: number;
  /** 펜이 지나는 점열. 프레임당 진행은 호길이가 아니라 이 배열의 인덱스로 센다. */
  samples: [number, number][];
  /** 펜을 드는 지점의 인덱스. 이 지점에서는 획이 이어지지 않는다. */
  penLifts: number[];
  wipe: HandDrawWipe | null;
}

export interface HandDrawWipe {
  left: number;
  top: number;
  width: number;
  height: number;
  delayPx: number;
  sweep: number;
  tMin: number;
  tMax: number;
}

export interface HandDrawProps {
  /**
   * 전처리 산출물이 있는 디렉터리. `staticFile("handdraw")` 처럼 넘긴다.
   * strokes.json, color.png, ink-mask.png, wipe-<id>.png 를 여기서 읽는다.
   */
  src: string;
  /**
   * strokes.json 을 직접 import 해서 넘기고 싶을 때 쓴다. 비우면 `src` 에서 받아온다.
   * `calculateHandDrawMetadata` 를 쓰면 자동으로 채워진다.
   */
  data?: HandDrawData;
  /** 펜을 든 손 이미지. 비우면 손 없이 그린다. */
  hand?: string;
  /** 손 높이 / 합성 높이. 손 그림의 종횡비가 다르면 조정한다. */
  handHeightRatio?: number;
  /** 손 이미지 안에서 펜촉이 있는 위치(정규화). 번들 에셋은 [0, 0]. */
  handTipAnchor?: [number, number];
  /** 종이 색. 비우면 strokes.json 에 담긴 값을 쓴다. */
  canvasColor?: string;
  className?: string;
  style?: CSSProperties;
}
