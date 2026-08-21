#!/usr/bin/env python3
"""
손 에셋 준비 — 일회성 자산 유틸리티 (패키지 런타임 의존성이 아니다).

gpt-image 계열은 투명 배경을 지원하지 않으므로 흰 배경으로 생성한 뒤 알파를 만든다.
"모든 흰색"을 지우면 펜대 하이라이트까지 뚫리므로, 테두리에서 연결된 흰색만 제거한다.

펜촉 앵커는 하드코딩하지 않고 검출한다. 좌상단에서 가장 가까운 내용 픽셀을 펜촉으로
보고 정규화 좌표로 내보내므로, 다른 손 그림을 넣어도 컴포넌트가 맞춰 배치할 수 있다.

사용법:
  python prepare-hand.py <입력.png> <출력.png> [--tol 12] [--feather 1]
"""
from __future__ import annotations

import argparse
import json
import sys

import cv2
import numpy as np


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--tol", type=int, default=12, help="흰색으로 볼 허용 오차")
    ap.add_argument("--feather", type=int, default=1, help="경계 부드럽게 (px)")
    args = ap.parse_args()

    img = cv2.imread(args.src, cv2.IMREAD_COLOR)
    if img is None:
        print(f"[err] 읽을 수 없습니다: {args.src}", file=sys.stderr)
        return 1
    h, w = img.shape[:2]

    # 테두리에서 연결된 흰색만 배경으로 본다 (내부 흰색은 보존)
    flood = img.copy()
    mask = np.zeros((h + 2, w + 2), np.uint8)
    lo = up = (args.tol,) * 3
    seeds = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1),
             (w // 2, 0), (w // 2, h - 1), (0, h // 2), (w - 1, h // 2)]
    for sx, sy in seeds:
        if flood[sy, sx].min() >= 255 - args.tol:
            cv2.floodFill(flood, mask, (sx, sy), (0, 0, 0), lo, up,
                          cv2.FLOODFILL_MASK_ONLY | (255 << 8))
    bg = mask[1:-1, 1:-1] > 0
    print(f"  배경으로 판정된 픽셀 {int(bg.sum())} / {h*w}  ({bg.mean()*100:.1f}%)")

    alpha = np.where(bg, 0, 255).astype(np.uint8)
    if args.feather > 0:
        k = args.feather * 2 + 1
        alpha = cv2.GaussianBlur(alpha, (k, k), 0)

    # 내용 경계로 자른다
    ys, xs = np.nonzero(alpha > 8)
    if ys.size == 0:
        print("[err] 내용이 없습니다", file=sys.stderr)
        return 1
    y0, y1, x0, x1 = int(ys.min()), int(ys.max()), int(xs.min()), int(xs.max())
    out = np.dstack([img, alpha])[y0:y1 + 1, x0:x1 + 1]
    oh, ow = out.shape[:2]

    # 펜촉 검출: 좌상단 원점에서 가장 가까운 내용 픽셀
    a = out[..., 3] > 8
    ys2, xs2 = np.nonzero(a)
    d = xs2.astype(np.int64) ** 2 + ys2.astype(np.int64) ** 2
    i = int(np.argmin(d))
    tx, ty = int(xs2[i]), int(ys2[i])

    cv2.imwrite(args.dst, out)
    meta = {
        "width": ow, "height": oh,
        "tipAnchorX": round(tx / ow, 5),
        "tipAnchorY": round(ty / oh, 5),
    }
    print(f"  잘라낸 크기 {ow}x{oh}")
    print(f"  펜촉 픽셀 ({tx}, {ty}) → 정규화 앵커 ({meta['tipAnchorX']}, {meta['tipAnchorY']})")
    print(f"[ok] {args.dst}")
    print("HAND_META=" + json.dumps(meta))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
