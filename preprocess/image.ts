/**
 * 이미지 입출력과 리샘플링.
 *
 * 리사이즈를 sharp 에 맡기지 않고 직접 구현한다. 커널이 다르면 임계값 결과가 미세하게
 * 달라지고, 그 차이가 골격·획 순서까지 전파되기 때문이다. 참조 구현과 프레임 단위로
 * 대조하려면 면적 평균(area average)을 정확히 재현해야 한다.
 */
import sharp from "sharp";

export interface RGB {
  data: Uint8Array; // 3채널 인터리브
  w: number;
  h: number;
}
export interface Gray {
  data: Float32Array;
  w: number;
  h: number;
}

export async function loadRGB(path: string): Promise<RGB> {
  const { data, info } = await sharp(path)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), w: info.width, h: info.height };
}

/**
 * 면적 평균 축소. 출력 픽셀 하나가 덮는 입력 사각형을 분수 가중치까지 반영해 평균한다.
 * 확대에는 쓰지 않는다 (선화를 키울 이유가 없다).
 */
export function resizeArea(src: RGB, ow: number, oh: number): RGB {
  const { data: s, w, h } = src;
  const out = new Uint8Array(ow * oh * 3);
  const sx = w / ow;
  const sy = h / oh;

  for (let oy = 0; oy < oh; oy++) {
    const fy0 = oy * sy;
    const fy1 = fy0 + sy;
    const y0 = Math.floor(fy0);
    const y1 = Math.min(h - 1, Math.ceil(fy1) - 1);

    for (let ox = 0; ox < ow; ox++) {
      const fx0 = ox * sx;
      const fx1 = fx0 + sx;
      const x0 = Math.floor(fx0);
      const x1 = Math.min(w - 1, Math.ceil(fx1) - 1);

      let acc0 = 0;
      let acc1 = 0;
      let acc2 = 0;
      let wsum = 0;

      for (let y = y0; y <= y1; y++) {
        // 위아래 끝 행은 겹치는 만큼만 센다
        const wy = Math.min(y + 1, fy1) - Math.max(y, fy0);
        if (wy <= 0) continue;
        for (let x = x0; x <= x1; x++) {
          const wx = Math.min(x + 1, fx1) - Math.max(x, fx0);
          if (wx <= 0) continue;
          const wgt = wy * wx;
          const i = (y * w + x) * 3;
          acc0 += s[i] * wgt;
          acc1 += s[i + 1] * wgt;
          acc2 += s[i + 2] * wgt;
          wsum += wgt;
        }
      }

      const o = (oy * ow + ox) * 3;
      out[o] = Math.round(acc0 / wsum);
      out[o + 1] = Math.round(acc1 / wsum);
      out[o + 2] = Math.round(acc2 / wsum);
    }
  }
  return { data: out, w: ow, h: oh };
}

/**
 * BT.601 휘도.
 *
 * 부동소수 계수를 쓰면 참조 구현과 경계 픽셀에서 어긋난다. OpenCV cvtColor 는
 * 14비트 고정소수점 정수 연산을 쓰므로 그 산술을 그대로 재현한다.
 *   gray = (R*4899 + G*9617 + B*1868 + (1<<13)) >> 14
 */
export function toGray(src: RGB): Gray {
  const { data, w, h } = src;
  const out = new Float32Array(w * h);
  for (let p = 0, i = 0; i < out.length; i++, p += 3) {
    out[i] =
      (data[p] * 4899 + data[p + 1] * 9617 + data[p + 2] * 1868 + 8192) >> 14;
  }
  return { data: out, w, h };
}

export async function writeRGBA(
  path: string,
  data: Uint8Array,
  w: number,
  h: number,
): Promise<void> {
  await sharp(Buffer.from(data), { raw: { width: w, height: h, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toFile(path);
}

export async function writeRGB(
  path: string,
  data: Uint8Array,
  w: number,
  h: number,
): Promise<void> {
  await sharp(Buffer.from(data), { raw: { width: w, height: h, channels: 3 } })
    .png({ compressionLevel: 9 })
    .toFile(path);
}
