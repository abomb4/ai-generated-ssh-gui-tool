#!/usr/bin/env python3
"""生成应用图标（32x32、32bpp 的 ICO）。

Ref: TASK-0004 / DD-0001 2.4「构建与打包」

图标是品牌占位图形：深色底 + 简称为首字母 L。视觉定稿随 S9（发布）替换，
替换时保持文件名 `crates/app/icons/icon.ico` 不变，构建脚本无需改动。
"""

from __future__ import annotations

import struct
from pathlib import Path

SIZE = 32
BG = (0x14, 0x16, 0x1A)  # tokens.css 的 --bg-0
FG = (0x4C, 0x9A, 0xFF)  # tokens.css 的 --ac


def build_pixels() -> list[list[tuple[int, int, int, int]]]:
    """画一个圆角深色底 + 居中字母 L 的 32x32 位图。"""
    pixels: list[list[tuple[int, int, int, int]]] = []
    margin, radius = 2, 6
    stem_x = range(11, 15)
    base_y = range(20, 24)
    for y in range(SIZE):
        row: list[tuple[int, int, int, int]] = []
        for x in range(SIZE):
            inside = margin <= x < SIZE - margin and margin <= y < SIZE - margin
            corner = (
                (x < margin + radius and y < margin + radius)
                or (x >= SIZE - margin - radius and y < margin + radius)
                or (x < margin + radius and y >= SIZE - margin - radius)
                or (x >= SIZE - margin - radius and y >= SIZE - margin - radius)
            )
            if not inside:
                row.append((0, 0, 0, 0))
                continue
            if corner:
                # 圆角处按到圆心的距离裁切
                cx = margin + radius if x < SIZE // 2 else SIZE - margin - radius
                cy = margin + radius if y < SIZE // 2 else SIZE - margin - radius
                if (x - cx) ** 2 + (y - cy) ** 2 > radius**2:
                    row.append((0, 0, 0, 0))
                    continue
            if (x in stem_x and 8 <= y <= 23) or (y in base_y and 11 <= x <= 21):
                row.append((*FG, 255))
            else:
                row.append((*BG, 255))
        pixels.append(row)
    return pixels


def build_ico(pixels: list[list[tuple[int, int, int, int]]]) -> bytes:
    xor = bytearray()
    for y in range(SIZE - 1, -1, -1):  # BMP 自下而上
        for x in range(SIZE):
            red, green, blue, alpha = pixels[y][x]
            xor += bytes((blue, green, red, alpha))

    mask_stride = ((SIZE + 31) // 32) * 4
    and_mask = bytes(mask_stride * SIZE)

    header = struct.pack("<IiiHHIIiiII", 40, SIZE, SIZE * 2, 1, 32, 0, len(xor) + len(and_mask), 0, 0, 0, 0)
    image = header + bytes(xor) + and_mask

    directory = struct.pack("<HHH", 0, 1, 1)
    entry = struct.pack("<BBBBHHII", SIZE, SIZE, 0, 0, 1, 32, len(image), 6 + 16)
    return directory + entry + image


def main() -> None:
    target = Path(__file__).resolve().parent.parent / "crates" / "app" / "icons" / "icon.ico"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(build_ico(build_pixels()))
    print(f"wrote {target} ({target.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
