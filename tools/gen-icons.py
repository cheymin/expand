#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
生成扩展图标(PNG 16/32/48/128 + SVG),无第三方依赖。
图标主题:蓝色圆角底 + 白色"复制/文档"图形(两个错位的文档 + 文字行)。
4x 超采样抗锯齿。
"""
import os
import struct
import zlib

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "icons")
SIZES = [16, 32, 48, 128]
SS = 4  # supersample factor

# ---------- 颜色 ----------
BLUE_TOP = (59, 130, 246)     # #3b82f6
BLUE_BOT = (29, 78, 216)      # #1d4ed8
WHITE = (255, 255, 255)
TRANSPARENT = (0, 0, 0, 0)


def lerp(a, b, t):
    return a + (b - a) * t


def grad_blue(ny):
    t = max(0.0, min(1.0, ny))
    r = int(lerp(BLUE_TOP[0], BLUE_BOT[0], t))
    g = int(lerp(BLUE_TOP[1], BLUE_BOT[1], t))
    b = int(lerp(BLUE_TOP[2], BLUE_BOT[2], t))
    return (r, g, b)


def in_rounded_rect(x, y, x0, y0, x1, y1, r):
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    dx = max(x0 + r - x, 0.0, x - (x1 - r))
    dy = max(y0 + r - y, 0.0, y - (y1 - r))
    if dx > 0 and dy > 0:
        return (dx * dx + dy * dy) <= r * r
    return True


def color_at(nx, ny):
    """nx, ny in [0,1]. 返回 RGBA。"""
    # 背景:圆角方框
    if in_rounded_rect(nx, ny, 0.06, 0.06, 0.94, 0.94, 0.22):
        col = grad_blue(ny)
        rgba = (col[0], col[1], col[2], 255)
    else:
        rgba = TRANSPARENT

    # 后置文档(浅一点 / 半透明白,制造层次)
    if in_rounded_rect(nx, ny, 0.40, 0.16, 0.80, 0.74, 0.06):
        rgba = (220, 233, 255, 255)

    # 前置文档(纯白)
    if in_rounded_rect(nx, ny, 0.20, 0.30, 0.60, 0.86, 0.06):
        rgba = (255, 255, 255, 255)

    # 文字行(蓝色)
    lines = [
        (0.30, 0.46, 0.52, 0.495),
        (0.30, 0.555, 0.52, 0.59),
        (0.30, 0.65, 0.45, 0.685),
    ]
    for (lx0, ly0, lx1, ly1) in lines:
        if in_rounded_rect(nx, ny, lx0, ly0, lx1, ly1, 0.012):
            rgba = (37, 99, 235, 255)
            break

    return rgba


def render(size):
    w = h = size * SS
    buf = bytearray(w * h * 4)
    for j in range(h):
        ny = (j + 0.5) / h
        row = j * w * 4
        for i in range(w):
            nx = (i + 0.5) / w
            r, g, b, a = color_at(nx, ny)
            idx = row + i * 4
            buf[idx] = r
            buf[idx + 1] = g
            buf[idx + 2] = b
            buf[idx + 3] = a
    # 下采样:4x4 平均
    out = bytearray(size * size * 4)
    for y in range(size):
        for x in range(size):
            sr = sg = sb = sa = 0
            for dj in range(SS):
                for di in range(SS):
                    sx = x * SS + di
                    sy = y * SS + dj
                    p = (sy * w + sx) * 4
                    sr += buf[p]
                    sg += buf[p + 1]
                    sb += buf[p + 2]
                    sa += buf[p + 3]
            n = SS * SS
            o = (y * size + x) * 4
            out[o] = sr // n
            out[o + 1] = sg // n
            out[o + 2] = sb // n
            out[o + 3] = sa // n
    return bytes(out)


def write_png(path, width, height, rgba):
    def chunk(tag, data):
        c = tag + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xffffffff)

    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(rgba[y * stride:(y + 1) * stride])
    idat = zlib.compress(bytes(raw), 9)
    with open(path, "wb") as f:
        f.write(sig)
        f.write(chunk(b"IHDR", ihdr))
        f.write(chunk(b"IDAT", idat))
        f.write(chunk(b"IEND", b""))


SVG = """<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3b82f6"/>
      <stop offset="1" stop-color="#1d4ed8"/>
    </linearGradient>
  </defs>
  <rect x="8" y="8" width="112" height="112" rx="28" fill="url(#bg)"/>
  <rect x="51" y="20" width="50" height="74" rx="7" fill="#dce9ff"/>
  <rect x="26" y="38" width="50" height="74" rx="7" fill="#ffffff"/>
  <rect x="36" y="58" width="30" height="5" rx="2.5" fill="#2563eb"/>
  <rect x="36" y="70" width="30" height="5" rx="2.5" fill="#2563eb"/>
  <rect x="36" y="82" width="20" height="5" rx="2.5" fill="#2563eb"/>
</svg>
"""


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for s in SIZES:
        data = render(s)
        path = os.path.join(OUT_DIR, "icon-%d.png" % s)
        write_png(path, s, s, data)
        print("wrote", path, s, "x", s)
    svg_path = os.path.join(OUT_DIR, "icon.svg")
    with open(svg_path, "w", encoding="utf-8") as f:
        f.write(SVG)
    print("wrote", svg_path)


if __name__ == "__main__":
    main()
