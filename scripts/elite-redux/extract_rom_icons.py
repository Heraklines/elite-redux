#!/usr/bin/env python
"""Extract real 32x64 two-frame GBA chibi party icons from the Elite Redux ROM
and replace synthesized (scaled-down front.png) icons in assets/images/pokemon/elite-redux/.

Usage:
  python scripts/elite-redux/extract_rom_icons.py [--all] [--rom PATH]
"""
from __future__ import annotations

import argparse
import json
import re
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_ROM = Path(r"D:\Games\ROMS\gba\Pokemon Elite Redux v2.65-beta2-debug.gba")
MANIFEST_PATH = ROOT / "src" / "data" / "elite-redux" / "er-sprite-manifest.ts"

BASE = 0x08000000
ICON_TABLE_OFF = 0xE2B4D8
PAL_IDX_OFF = 0xE30F88
PAL_BASE_OFF = 0x4ADEA0


def bgr555_to_rgba(val: int, transparent: bool = False) -> tuple[int, int, int, int]:
    if transparent:
        return (0, 0, 0, 0)
    r = ((val >> 0) & 31) * 255 // 31
    g = ((val >> 5) & 31) * 255 // 31
    b = ((val >> 10) & 31) * 255 // 31
    return (r, g, b, 255)


def load_palettes(rom: bytes) -> list[list[tuple[int, int, int, int]]]:
    pals = []
    for pi in range(6):
        off = PAL_BASE_OFF + pi * 32
        pal = []
        for c in range(16):
            v = struct.unpack_from("<H", rom, off + c * 2)[0]
            pal.append(bgr555_to_rgba(v, transparent=(c == 0)))
        pals.append(pal)
    return pals


def decode_4bpp_32x64(data: bytes, pal: list[tuple[int, int, int, int]]) -> bytes:
    """Decode 1024-byte GBA 4bpp (4x8 tiles of 8x8 px) into 32x64 RGBA bytes."""
    w, h = 32, 64
    rgba = bytearray(w * h * 4)
    for tile in range(32):  # 4 cols * 8 rows
        tx = (tile % 4) * 8
        ty = (tile // 4) * 8
        base = tile * 32
        for y in range(8):
            row_off = base + y * 4
            py = ty + y
            for x in range(0, 8, 2):
                b = data[row_off + (x // 2)]
                lo = b & 0x0F
                hi = (b >> 4) & 0x0F
                p1 = (py * w + (tx + x)) * 4
                rgba[p1 : p1 + 4] = bytes(pal[lo])
                p2 = p1 + 4
                rgba[p2 : p2 + 4] = bytes(pal[hi])
    return bytes(rgba)


def encode_rgba_png(w: int, h: int, rgba: bytes) -> bytes:
    def chunk(ctype: bytes, cdata: bytes) -> bytes:
        crc = zlib.crc32(ctype + cdata) & 0xFFFFFFFF
        return struct.pack(">I", len(cdata)) + ctype + cdata + struct.pack(">I", crc)

    raw = bytearray()
    stride = w * 4
    for y in range(h):
        raw.append(0)  # filter type 0 (None)
        raw.extend(rgba[y * stride : (y + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )


def is_synthesized_icon(png_path: Path) -> bool:
    """synth-icons.mjs wrote RGBA (color_type=6) 32x64 PNGs; upstream icons are indexed (color_type=3)."""
    if not png_path.exists():
        return True
    buf = png_path.read_bytes()
    if len(buf) < 26 or buf[:8] != b"\x89PNG\r\n\x1a\n":
        return True
    color_type = buf[25]
    return color_type == 6


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--rom", type=Path, default=DEFAULT_ROM)
    ap.add_argument("--all", action="store_true", help="Replace all valid icons, not just synthesized/missing ones")
    args = ap.parse_args()

    rom = args.rom.read_bytes()
    pals = load_palettes(rom)
    placeholder_ptr = struct.unpack_from("<I", rom, ICON_TABLE_OFF)[0]

    text = MANIFEST_PATH.read_text(encoding="utf-8")
    m = re.search(r"export const ER_SPRITE_MANIFEST[^=]*=\s*(\[[\s\S]*?\])\s*as const;", text)
    if not m:
        raise RuntimeError("Could not parse ER_SPRITE_MANIFEST")
    manifest = json.loads(m.group(1))

    replaced = 0
    skipped_upstream = 0
    skipped_placeholder = 0
    skipped_oob = 0

    for entry in manifest:
        sid = entry["speciesId"]
        icon_path = ROOT / entry["paths"]["icon"]

        if not args.all and not is_synthesized_icon(icon_path):
            skipped_upstream += 1
            continue

        if sid <= 0 or sid >= 3571:
            skipped_oob += 1
            continue

        icon_ptr = struct.unpack_from("<I", rom, ICON_TABLE_OFF + sid * 4)[0]
        if icon_ptr == 0 or icon_ptr == placeholder_ptr or not (BASE <= icon_ptr < BASE + len(rom) - 1024):
            skipped_placeholder += 1
            continue

        pal_idx = rom[PAL_IDX_OFF + sid]
        if pal_idx >= 6:
            pal_idx = 0

        raw_4bpp = rom[icon_ptr - BASE : icon_ptr - BASE + 1024]
        rgba = decode_4bpp_32x64(raw_4bpp, pals[pal_idx])
        png_bytes = encode_rgba_png(32, 64, rgba)

        icon_path.parent.mkdir(parents=True, exist_ok=True)
        icon_path.write_bytes(png_bytes)
        replaced += 1

    print(f"ROM icons extracted -> replaced={replaced}, kept_upstream={skipped_upstream}, skipped_placeholder={skipped_placeholder}, skipped_oob={skipped_oob}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
