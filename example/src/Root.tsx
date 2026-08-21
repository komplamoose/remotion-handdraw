import { Composition, staticFile } from "remotion";
// 배포된 패키지에서는 `from "remotion-handdraw"` 로 쓴다.
import { HandDraw, calculateHandDrawMetadata } from "../../dist/src/index.js";

export const Root: React.FC = () => (
  <>
  <Composition
    id="Scene"
    component={HandDraw}
    // 길이·해상도·프레임률은 전처리 산출물에서 읽는다. 직접 적을 필요가 없다.
    calculateMetadata={calculateHandDrawMetadata}
    // calculateMetadata 가 채우므로 여기 값은 자리 표시자다
    durationInFrames={1}
    fps={30}
    width={16}
    height={9}
    defaultProps={{
      src: staticFile("handdraw"),
      hand: staticFile("hand.png"),
    }}
  />
  {/* 주석을 손으로 쓰지 않고 annotate 로 생성한 경우 */}
  <Composition
    id="SceneAuto"
    component={HandDraw}
    calculateMetadata={calculateHandDrawMetadata}
    durationInFrames={1}
    fps={30}
    width={16}
    height={9}
    defaultProps={{
      src: staticFile("auto"),
      hand: staticFile("hand.png"),
    }}
  />
  </>
);
