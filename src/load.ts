import type { HandDrawData } from "./types.js";

export const joinUrl = (base: string, name: string) =>
  base.endsWith("/") ? base + name : `${base}/${name}`;

/**
 * strokes.json 을 읽는다.
 *
 * 404 를 그냥 흘리면 나중에 `undefined.map` 같은 엉뚱한 오류로 터져서 원인을 찾기
 * 어렵다. 전처리를 안 돌렸거나 public 디렉터리가 어긋난 흔한 실수이므로 그 자리에서
 * 무엇을 해야 하는지 알려준다.
 */
export async function fetchHandDrawData(src: string): Promise<HandDrawData> {
  const url = joinUrl(src, "strokes.json");
  let res: Response;
  try {
    res = await fetch(url);
  } catch (cause) {
    throw new Error(`remotion-handdraw: ${url} 을 요청할 수 없습니다.`, { cause });
  }
  if (!res.ok) {
    throw new Error(
      `remotion-handdraw: ${url} 을 찾을 수 없습니다 (HTTP ${res.status}).\n` +
        `전처리를 먼저 돌렸는지, 그리고 산출물이 Remotion 의 public 디렉터리 안에 있는지 확인하세요:\n` +
        `  npx remotion-handdraw prepare <이미지> <주석.json> --out public/handdraw`,
    );
  }
  const data = (await res.json()) as HandDrawData;
  if (!data || !Array.isArray(data.elements)) {
    throw new Error(
      `remotion-handdraw: ${url} 의 형식이 올바르지 않습니다 (elements 배열이 없습니다).`,
    );
  }
  return data;
}
