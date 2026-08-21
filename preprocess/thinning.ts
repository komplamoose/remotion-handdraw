/**
 * Zhang–Suen 세선화.
 *
 * T. Y. Zhang, C. Y. Suen, "A fast parallel algorithm for thinning digital patterns",
 * Communications of the ACM 27(3), 1984, pp. 236–239.
 *
 * 이진 전경을 1픽셀 폭 골격으로 줄인다. 두 부반복을 변화가 없을 때까지 되풀이한다.
 */

/** mask: 0/1, 반환값도 0/1. 입력은 변경하지 않는다. */
export function zhangSuenThin(
  mask: Uint8Array,
  w: number,
  h: number,
  maxIterations = 160,
): Uint8Array {
  const img = Uint8Array.from(mask);
  const doomed: number[] = [];

  // P2..P9: 북에서 시계방향
  const dx = [0, 1, 1, 1, 0, -1, -1, -1];
  const dy = [-1, -1, 0, 1, 1, 1, 0, -1];

  for (let iter = 0; iter < maxIterations; iter++) {
    let changed = false;

    for (let step = 0; step < 2; step++) {
      doomed.length = 0;

      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!img[i]) continue;

          // 이웃을 P2..P9 순서로 읽는다
          let b = 0;
          let a = 0;
          let prev = img[(y + dy[7]) * w + (x + dx[7])]; // P9
          const n: number[] = [];
          for (let k = 0; k < 8; k++) {
            const v = img[(y + dy[k]) * w + (x + dx[k])];
            n.push(v);
            b += v;
            if (prev === 0 && v === 1) a++;
            prev = v;
          }

          if (b < 2 || b > 6 || a !== 1) continue;

          const [p2, , p4, , p6, , p8] = n; // P2 북, P4 동, P6 남, P8 서
          if (step === 0) {
            if (p2 * p4 * p6 !== 0) continue;
            if (p4 * p6 * p8 !== 0) continue;
          } else {
            if (p2 * p4 * p8 !== 0) continue;
            if (p2 * p6 * p8 !== 0) continue;
          }
          doomed.push(i);
        }
      }

      if (doomed.length) {
        for (const i of doomed) img[i] = 0;
        changed = true;
      }
    }

    if (!changed) break;
  }
  return img;
}
