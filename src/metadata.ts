import type { CalculateMetadataFunction } from "remotion";
import { fetchHandDrawData } from "./load.js";
import type { HandDrawProps } from "./types.js";

/**
 * Composition 의 길이·해상도·프레임률을 전처리 산출물에서 읽어온다.
 *
 * 이 값들은 이미지 크기와 주석 타이밍에서 이미 결정되어 있으므로, 사용자가 다시
 * 적으면 어긋날 여지만 생긴다. Remotion 의 calculateMetadata 로 넘겨서 한 곳에서만
 * 정해지게 한다.
 */
// Remotion 은 props 타입이 Record<string, unknown> 을 만족하길 요구한다.
// 인터페이스에 인덱스 시그니처를 넣으면 오타를 잡아주지 못하므로 여기서만 교차한다.
export const calculateHandDrawMetadata: CalculateMetadataFunction<
  HandDrawProps & Record<string, unknown>
> = async ({ props }) => {
  const data = props.data ?? (await fetchHandDrawData(props.src));
  return {
    durationInFrames: data.totalFrames,
    width: data.outW,
    height: data.outH,
    fps: data.fps,
    props: { ...props, data },
  };
};
