#!/usr/bin/env python3
"""
fetch_photoreal_textures.py — FilmicArchive Online Cinema v91 Photorealistic PBR Fetcher
========================================================================================
Downloads genuine CC0 camera-photoscanned PBR maps (Albedo + NormalGL + Roughness + AO)
from Poly Haven and AmbientCG public APIs, color-calibrates them for ACES Filmic cinema
lighting & multi-theme tinting, composites real photoscanned leather/fabric/metal bases
into specialty cinema/Chanel textures, and writes optimized progressive JPEGs into:
  static/watchroom/textures/

Dependencies:
  pip install pillow numpy

Usage:
  python fetch_photoreal_textures.py                  # 1024px (recommended for Render & mobile)
  python fetch_photoreal_textures.py --size 2048      # 2048px (ultra-sharp local 4K screening)
  python fetch_photoreal_textures.py --only marble    # update only matching material(s)
  python fetch_photoreal_textures.py --no-backup      # skip automatic backup
"""

from __future__ import annotations

import argparse
import io
import json
import os
import shutil
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image

# Ensure clean UTF-8 console output on Windows
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

ROOT_DIR = Path(__file__).resolve().parent
TEX_DIR = ROOT_DIR / "static" / "watchroom" / "textures"
BACKUP_DIR = ROOT_DIR / "static" / "watchroom" / "textures_backup"
CACHE_DIR = ROOT_DIR / ".pbr_cache"

USER_AGENT = "FilmicArchiveCinemaPBR/1.0 (+https://filmicarchive-server.onrender.com)"


# ──────────────────────────── Pure-NumPy Image / Normal / AO DSP ────────────────────────────

def resize_arr(arr: np.ndarray, size_wh: Tuple[int, int]) -> np.ndarray:
    w, h = size_wh
    if arr.shape[1] == w and arr.shape[0] == h:
        return arr.astype(np.float32)
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    im = im.resize((w, h), Image.Resampling.LANCZOS)
    return np.asarray(im, dtype=np.float32)


def save_jpg(arr: np.ndarray, rel_path: str, quality: int = 90) -> None:
    out_path = TEX_DIR / rel_path
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if arr.ndim == 2:
        arr = np.stack([arr, arr, arr], axis=-1)
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    im.save(out_path, format="JPEG", quality=quality, progressive=True, optimize=True)


def fft_gaussian(img2d: np.ndarray, sigma: float) -> np.ndarray:
    """Periodic (wrap-around) 2D Gaussian blur using pure NumPy FFT."""
    if sigma <= 0.1:
        return img2d.astype(np.float32)
    h, w = img2d.shape
    ky = 2.0 * np.pi * np.fft.fftfreq(h)[:, None]
    kx = 2.0 * np.pi * np.fft.fftfreq(w)[None, :]
    filt = np.exp(-0.5 * (sigma ** 2) * (kx * kx + ky * ky))
    return np.real(np.fft.ifft2(np.fft.fft2(img2d) * filt)).astype(np.float32)


def sobel_wrap(height: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
    """Wrap-aware 3x3 Sobel gradients using pure NumPy roll."""
    h = height.astype(np.float32)
    tl = np.roll(np.roll(h, 1, axis=0), 1, axis=1)
    tc = np.roll(h, 1, axis=0)
    tr = np.roll(np.roll(h, 1, axis=0), -1, axis=1)
    ml = np.roll(h, 1, axis=1)
    mr = np.roll(h, -1, axis=1)
    bl = np.roll(np.roll(h, -1, axis=0), 1, axis=1)
    bc = np.roll(h, -1, axis=0)
    br = np.roll(np.roll(h, -1, axis=0), -1, axis=1)
    gx = ((tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl)) / 8.0
    gy = ((bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr)) / 8.0
    return gx, gy


def height_to_normal(height: np.ndarray, strength: float = 4.0) -> np.ndarray:
    """Convert scalar heightfield to OpenGL tangent-space Normal map (RGB 0..255)."""
    gx, gy = sobel_wrap(height)
    nx = -gx * strength
    ny = gy * strength  # OpenGL +Y up
    nz = np.ones_like(nx)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    return np.stack([
        (nx / ln * 0.5 + 0.5) * 255.0,
        (ny / ln * 0.5 + 0.5) * 255.0,
        (nz / ln * 0.5 + 0.5) * 255.0,
    ], axis=-1).astype(np.float32)


def scale_normal(nrm_rgb: np.ndarray, factor: float) -> np.ndarray:
    n = nrm_rgb.astype(np.float32) / 255.0 * 2.0 - 1.0
    nx = n[:, :, 0] * factor
    ny = n[:, :, 1] * factor
    nz = np.maximum(n[:, :, 2], 0.1)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    return np.stack([
        (nx / ln * 0.5 + 0.5) * 255.0,
        (ny / ln * 0.5 + 0.5) * 255.0,
        (nz / ln * 0.5 + 0.5) * 255.0,
    ], axis=-1).astype(np.float32)


def blend_normals_whiteout(base_nrm: np.ndarray, detail_nrm: np.ndarray, detail_wt: float = 1.0) -> np.ndarray:
    """Whiteout normal blending: combines macro sculpted normals with real photoscanned micro-normals."""
    n1 = base_nrm.astype(np.float32) / 255.0 * 2.0 - 1.0
    n2 = detail_nrm.astype(np.float32) / 255.0 * 2.0 - 1.0
    nx = n1[:, :, 0] + n2[:, :, 0] * detail_wt
    ny = n1[:, :, 1] + n2[:, :, 1] * detail_wt
    nz = np.maximum(n1[:, :, 2] * n2[:, :, 2], 0.08)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    return np.stack([
        (nx / ln * 0.5 + 0.5) * 255.0,
        (ny / ln * 0.5 + 0.5) * 255.0,
        (nz / ln * 0.5 + 0.5) * 255.0,
    ], axis=-1).astype(np.float32)


def normal_to_ao(nrm_rgb: np.ndarray, strength: float = 0.55) -> np.ndarray:
    """Estimate seamless AO from an OpenGL normal map via periodic Poisson integration."""
    n = nrm_rgb.astype(np.float32) / 255.0 * 2.0 - 1.0
    nz = np.maximum(n[:, :, 2], 0.15)
    gx = -n[:, :, 0] / nz
    gy = -n[:, :, 1] / nz  # convert OpenGL +Y up back to image +Y down
    h, w = gx.shape
    ky = 2.0 * np.pi * np.fft.fftfreq(h)[:, None]
    kx = 2.0 * np.pi * np.fft.fftfreq(w)[None, :]
    denom = kx * kx + ky * ky
    denom[0, 0] = 1.0
    F_h = (-1j * kx * np.fft.fft2(gx) - 1j * ky * np.fft.fft2(gy)) / denom
    F_h[0, 0] = 0.0
    ht = np.real(np.fft.ifft2(F_h)).astype(np.float32)
    h_norm = (ht - ht.min()) / (ht.max() - ht.min() + 1e-8)
    b1 = fft_gaussian(h_norm, 3.0)
    b2 = fft_gaussian(h_norm, 14.0)
    cavity = np.clip((b1 - h_norm) * 2.4 + (b2 - h_norm) * 1.4, 0.0, 1.0)
    ao = np.clip(1.0 - cavity * strength, 0.28, 1.0) * 255.0
    return np.stack([ao, ao, ao], axis=-1).astype(np.float32)


def neutralize_albedo(rgb: np.ndarray, target_mean: float = 205.0, contrast: float = 1.05, keep_chroma: float = 0.08) -> np.ndarray:
    """Convert real photoscanned albedo to neutral high-key grey so Three.js pal.* color tinting looks vivid."""
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    m = float(lum.mean()) + 1e-5
    # Gently keep micro-chroma variation while centering luminance on target_mean
    lum_adj = (lum - m) * contrast + target_mean
    lum_adj = np.clip(lum_adj, 45.0, 248.0)
    if keep_chroma > 0.0:
        scale = lum_adj / (lum + 1e-5)
        tinted = rgb * scale[:, :, None]
        out = lum_adj[:, :, None] * (1.0 - keep_chroma) + tinted * keep_chroma
    else:
        out = np.stack([lum_adj, lum_adj, lum_adj], axis=-1)
    return np.clip(out, 0.0, 255.0).astype(np.float32)


def grade_rgb_target(rgb: np.ndarray, target_rgb: Tuple[float, float, float], contrast: float = 1.0, sat_keep: float = 0.35) -> np.ndarray:
    """Grade a real photoscan toward a cinema target RGB while preserving natural photo variance."""
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    m = float(lum.mean()) + 1e-5
    rel_lum = np.clip(1.0 + ((lum / m) - 1.0) * contrast, 0.22, 1.85)
    t = np.array(target_rgb, dtype=np.float32)[None, None, :]
    base = t * rel_lum[:, :, None]
    if sat_keep > 0.0:
        # Preserve original photographic hue variation relative to its own mean
        mean_c = rgb.mean(axis=(0, 1), keepdims=True) + 1e-5
        ratio = np.clip(rgb / mean_c, 0.55, 1.55)
        photo_var = t * ratio
        out = base * (1.0 - sat_keep) + photo_var * sat_keep
    else:
        out = base
    return np.clip(out, 0.0, 255.0).astype(np.float32)


def grade_nero_marquina_marble(rgb: np.ndarray, rough: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
    """Transform any real photoscanned veined marble into Nero Marquina black + antique-gold veins."""
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    # Detect veins as high-deviation features from local median/blur (works for both white-on-black & dark-on-white marble!)
    blur = fft_gaussian(lum, 24.0)
    dev = np.abs(lum - blur)
    p92 = float(np.percentile(dev, 92)) + 1e-5
    vein = np.clip((dev - p92 * 0.42) / (p92 * 1.15), 0.0, 1.0) ** 1.35
    fine_vein = np.clip((np.abs(lum - fft_gaussian(lum, 6.0)) - p92 * 0.28) / (p92 * 0.9), 0.0, 1.0) ** 1.6
    vein_total = np.clip(vein * 0.85 + fine_vein * 0.45, 0.0, 1.0)

    # Obsidian stone base with subtle natural mineral clouding
    cloud = np.clip((blur - blur.mean()) / (blur.std() + 1e-5) * 0.18 + 1.0, 0.72, 1.28)
    stone = np.stack([16.0 * cloud, 16.5 * cloud, 19.0 * cloud], axis=-1)
    # Warm champagne-gold & ivory mineral veins
    gold_vein = np.array([196.0, 164.0, 112.0], dtype=np.float32)[None, None, :]
    ivory_vein = np.array([218.0, 210.0, 196.0], dtype=np.float32)[None, None, :]
    vein_col = gold_vein * 0.72 + ivory_vein * 0.28
    albedo = stone * (1.0 - vein_total[:, :, None]) + vein_col * vein_total[:, :, None]

    # Polished stone is glossy (~0.18), mineral veins slightly rougher (~0.36)
    r_lum = rough.mean(axis=2) / 255.0
    r_norm = (r_lum - r_lum.mean()) * 0.35 + 0.20 + vein_total * 0.18
    r_out = np.clip(r_norm, 0.10, 0.55) * 255.0
    return np.clip(albedo, 0, 255).astype(np.float32), np.stack([r_out] * 3, axis=-1).astype(np.float32)


def remap_roughness(rough: np.ndarray, target_min: float, target_max: float) -> np.ndarray:
    r = rough.mean(axis=2)
    lo, hi = float(np.percentile(r, 2)), float(np.percentile(r, 98))
    if hi - lo < 1.0:
        norm = np.full_like(r, 0.5)
    else:
        norm = np.clip((r - lo) / (hi - lo), 0.0, 1.0)
    out = (target_min + norm * (target_max - target_min)) * 255.0
    return np.stack([out, out, out], axis=-1).astype(np.float32)


# ──────────────────────────── Network Fetchers (Poly Haven + AmbientCG) ────────────────────────────

def http_get_bytes(url: str, timeout: int = 45) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def http_get_json(url: str, timeout: int = 25) -> dict:
    return json.loads(http_get_bytes(url, timeout=timeout).decode("utf-8"))


def decode_image_bytes(data: bytes) -> np.ndarray:
    im = Image.open(io.BytesIO(data)).convert("RGB")
    return np.asarray(im, dtype=np.float32)


def fetch_polyhaven_pack(asset_id: str, res_key: str = "1k") -> Optional[Dict[str, np.ndarray]]:
    """Fetch Albedo, NormalGL, Roughness, AO from Poly Haven CC0 API."""
    cache_dir = CACHE_DIR / "polyhaven" / f"{asset_id}_{res_key}"
    cache_dir.mkdir(parents=True, exist_ok=True)
    meta_file = cache_dir / "files.json"
    try:
        if meta_file.exists():
            meta = json.loads(meta_file.read_text(encoding="utf-8"))
        else:
            meta = http_get_json(f"https://api.polyhaven.com/files/{urllib.parse.quote(asset_id)}")
            meta_file.write_text(json.dumps(meta), encoding="utf-8")
    except Exception:
        return None

    def pick_url(keys: List[str]) -> Optional[str]:
        for k in keys:
            node = meta.get(k)
            if not isinstance(node, dict):
                continue
            for rk in (res_key, "1k", "2k"):
                rnode = node.get(rk)
                if isinstance(rnode, dict):
                    for fmt in ("jpg", "png"):
                        if fmt in rnode and isinstance(rnode[fmt], dict) and "url" in rnode[fmt]:
                            return rnode[fmt]["url"]
        return None

    urls = {
        "albedo": pick_url(["Diffuse", "diff", "col", "albedo"]),
        "normal": pick_url(["nor_gl", "Normal", "nor_dx"]),
        "rough":  pick_url(["Rough", "rough", "arm"]),
        "ao":     pick_url(["AO", "ao", "arm"]),
    }
    if not urls["albedo"] or not urls["normal"]:
        return None

    out: Dict[str, np.ndarray] = {}
    arm_cache = None
    for slot, url in urls.items():
        if not url:
            continue
        fname = cache_dir / f"{slot}_{os.path.basename(urllib.parse.urlparse(url).path)}"
        try:
            if fname.exists():
                raw = fname.read_bytes()
            else:
                raw = http_get_bytes(url)
                fname.write_bytes(raw)
            arr = decode_image_bytes(raw)
            if "_arm_" in url.lower() or "/arm" in url.lower():
                arm_cache = arr
                if slot == "ao":
                    out["ao"] = np.stack([arr[:, :, 0]] * 3, axis=-1)
                elif slot == "rough":
                    out["rough"] = np.stack([arr[:, :, 1]] * 3, axis=-1)
            else:
                # If only DirectX normal existed, flip green channel to OpenGL
                if slot == "normal" and "nor_dx" in url.lower():
                    arr[:, :, 1] = 255.0 - arr[:, :, 1]
                out[slot] = arr
        except Exception:
            if slot in ("albedo", "normal"):
                return None

    if "rough" not in out:
        out["rough"] = np.full_like(out["albedo"], 180.0)
    if "ao" not in out:
        out["ao"] = normal_to_ao(out["normal"], strength=0.55)
    return out


def fetch_ambientcg_pack(asset_id: str, res_tag: str = "1K-JPG") -> Optional[Dict[str, np.ndarray]]:
    """Fetch CC0 PBR zip from AmbientCG and extract Color, NormalGL, Roughness, AO."""
    cache_zip = CACHE_DIR / "ambientcg" / f"{asset_id}_{res_tag}.zip"
    cache_zip.parent.mkdir(parents=True, exist_ok=True)

    if not cache_zip.exists():
        dl_url = f"https://ambientcg.com/get?file={urllib.parse.quote(asset_id)}_{res_tag}.zip"
        try:
            data = http_get_bytes(dl_url, timeout=60)
            if len(data) < 4096 or data[:2] != b"PK":
                return None
            cache_zip.write_bytes(data)
        except Exception:
            return None

    try:
        out: Dict[str, np.ndarray] = {}
        with zipfile.ZipFile(cache_zip, "r") as zf:
            names = zf.namelist()
            def find_member(tokens: List[str]) -> Optional[str]:
                for tok in tokens:
                    for n in names:
                        nl = n.lower()
                        if nl.endswith((".jpg", ".jpeg", ".png")) and tok in nl:
                            return n
                return None

            m_col = find_member(["_color.", "color."])
            m_nrm = find_member(["_normalgl.", "normalgl.", "_normaldx."])
            m_rgh = find_member(["_roughness.", "roughness."])
            m_ao  = find_member(["_ambientocclusion.", "ambientocclusion.", "_ao."])
            if not m_col or not m_nrm:
                return None
            out["albedo"] = decode_image_bytes(zf.read(m_col))
            nrm = decode_image_bytes(zf.read(m_nrm))
            if "normaldx" in m_nrm.lower():
                nrm[:, :, 1] = 255.0 - nrm[:, :, 1]
            out["normal"] = nrm
            out["rough"] = decode_image_bytes(zf.read(m_rgh)) if m_rgh else np.full_like(out["albedo"], 180.0)
            out["ao"] = decode_image_bytes(zf.read(m_ao)) if m_ao else normal_to_ao(nrm, strength=0.55)
            return out
    except Exception:
        try:
            cache_zip.unlink()
        except Exception:
            pass
        return None


def search_ambientcg_ids(keyword: str, limit: int = 5) -> List[str]:
    """Dynamic fallback: ask AmbientCG API v2 for current valid CC0 Material IDs."""
    try:
        q = urllib.parse.urlencode({"q": keyword, "type": "Material", "limit": str(limit)})
        data = http_get_json(f"https://ambientcg.com/api/v2/full_json?{q}")
        assets = data.get("foundAssets") or []
        return [a["assetId"] for a in assets if isinstance(a, dict) and a.get("assetId")]
    except Exception:
        return []


def fetch_best_scan(
    label: str,
    polyhaven_ids: List[str],
    ambientcg_ids: List[str],
    search_keyword: str,
    size: int,
) -> Optional[Dict[str, np.ndarray]]:
    ph_res = "2k" if size >= 2048 else "1k"
    acg_res = "2K-JPG" if size >= 2048 else "1K-JPG"

    for pid in polyhaven_ids:
        print(f"    -> trying Poly Haven '{pid}' ({ph_res}) ...", end=" ", flush=True)
        pack = fetch_polyhaven_pack(pid, ph_res)
        if pack:
            print("OK")
            return pack
        print("skip")

    for aid in ambientcg_ids:
        print(f"    -> trying AmbientCG '{aid}' ({acg_res}) ...", end=" ", flush=True)
        pack = fetch_ambientcg_pack(aid, acg_res)
        if pack:
            print("OK")
            return pack
        print("skip")

    if search_keyword:
        print(f"    -> searching AmbientCG API for '{search_keyword}' ...", flush=True)
        for aid in search_ambientcg_ids(search_keyword, limit=4):
            if aid in ambientcg_ids:
                continue
            print(f"       trying '{aid}' ({acg_res}) ...", end=" ", flush=True)
            pack = fetch_ambientcg_pack(aid, acg_res)
            if pack:
                print("OK")
                return pack
            print("skip")

    print(f"    !! Could not download scan for {label}; keeping existing bundled texture.")
    return None


# ──────────────────────────── Composite Builders on Real Photoscans ────────────────────────────

def build_ceiling_grid_from_scan(scan: Dict[str, np.ndarray], size: int) -> Dict[str, np.ndarray]:
    """Composite real photoscanned acoustic mineral-fiber ceiling onto a recessed T-bar grid."""
    alb = neutralize_albedo(resize_arr(scan["albedo"], (size, size)), target_mean=132.0, contrast=1.15, keep_chroma=0.04)
    nrm_base = resize_arr(scan["normal"], (size, size))
    rgh_base = remap_roughness(resize_arr(scan["rough"], (size, size)), 0.80, 0.96)
    ao_base = resize_arr(scan["ao"], (size, size))

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    cells = 4.0
    fu = np.abs(((xx * cells) % 1.0) - 0.5) * 2.0  # 0 at tile center, 1 at T-bar edge
    fv = np.abs(((yy * cells) % 1.0) - 0.5) * 2.0
    edge = np.maximum(fu, fv)
    # Recessed matte aluminum T-bar (outer 6%) + beveled acoustic tile lip
    tbar = np.clip((edge - 0.935) / 0.025, 0.0, 1.0)
    bevel = np.clip((edge - 0.87) / 0.07, 0.0, 1.0) * (1.0 - tbar)
    h_grid = 1.0 - bevel * 0.45 - tbar * 0.72
    nrm_grid = height_to_normal(h_grid, strength=7.5)

    nrm = blend_normals_whiteout(nrm_grid, nrm_base, detail_wt=0.75)
    tbar_col = np.array([38.0, 40.0, 44.0], dtype=np.float32)[None, None, :]
    alb_out = alb * (1.0 - tbar[:, :, None]) + tbar_col * tbar[:, :, None]
    alb_out *= (1.0 - bevel[:, :, None] * 0.22)
    rgh_out = rgh_base * (1.0 - tbar[:, :, None]) + (0.48 * 255.0) * tbar[:, :, None]
    ao_grid = np.clip(1.0 - bevel * 0.38 - tbar * 0.45, 0.25, 1.0)
    ao_out = ao_base * ao_grid[:, :, None]
    return {"albedo": alb_out, "normal": nrm, "rough": rgh_out, "ao": ao_out}


def build_quilted_leather_from_scan(scan: Dict[str, np.ndarray], size: int) -> Dict[str, np.ndarray]:
    """Composite Chanel 4x4 diamond matelasse pillowing + twin stitches onto REAL photoscanned leather."""
    alb_src = resize_arr(scan["albedo"], (size, size))
    nrm_src = resize_arr(scan["normal"], (size, size))
    rgh_src = remap_roughness(resize_arr(scan["rough"], (size, size)), 0.34, 0.68)
    ao_src  = resize_arr(scan["ao"], (size, size)) / 255.0

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    u = (xx + yy) * 4.0
    v = (xx - yy) * 4.0
    du = np.abs(u - np.round(u))
    dv = np.abs(v - np.round(v))
    pu = np.sin(np.clip(du * 2.0, 0.0, 1.0) * (np.pi / 2.0)) ** 0.56
    pv = np.sin(np.clip(dv * 2.0, 0.0, 1.0) * (np.pi / 2.0)) ** 0.56
    pillow = pu * pv
    valley = np.exp(-((np.minimum(du, dv)) / 0.042) ** 2)
    stitch_u = np.exp(-(du / 0.011) ** 2) * (0.5 + 0.5 * np.cos(2.0 * np.pi * v * 14.0))
    stitch_v = np.exp(-(dv / 0.011) ** 2) * (0.5 + 0.5 * np.cos(2.0 * np.pi * u * 14.0))
    stitch = np.clip(np.maximum(stitch_u, stitch_v), 0.0, 1.0)
    hole_u = np.exp(-(du / 0.008) ** 2) * np.exp(-((np.abs((v * 14.0) - np.round(v * 14.0))) / 0.18) ** 2)
    hole_v = np.exp(-(dv / 0.008) ** 2) * np.exp(-((np.abs((u * 14.0) - np.round(u * 14.0))) / 0.18) ** 2)
    holes = np.clip(np.maximum(hole_u, hole_v), 0.0, 1.0)

    h_quilt = pillow * 1.0 - valley * 0.24 + stitch * 0.06 - holes * 0.15
    nrm_quilt = height_to_normal(h_quilt, strength=10.5)
    # Whiteout normal blend: real photoscanned leather pores ride on top of quilted diamond pillowing!
    nrm_out = blend_normals_whiteout(nrm_quilt, nrm_src, detail_wt=0.85)

    ao_quilt = np.clip(0.30 + 0.70 * (pillow ** 0.45) - valley * 0.25 - holes * 0.26, 0.18, 1.0)
    ao_out = np.clip(ao_src * ao_quilt[:, :, None], 0.15, 1.0) * 255.0

    rgh_f = np.clip((rgh_src[:, :, 0] / 255.0) * (0.85 + (1.0 - pillow) * 0.42) + valley * 0.18 + stitch * 0.14, 0.22, 0.94)
    rgh_out = np.stack([rgh_f * 255.0] * 3, axis=-1)

    blk = grade_rgb_target(alb_src, (34.0, 34.0, 37.0), contrast=1.15, sat_keep=0.12)
    blk = blk * (0.62 + 0.38 * pillow[:, :, None]) + stitch[:, :, None] * 9.0
    ox = grade_rgb_target(alb_src, (98.0, 18.0, 24.0), contrast=1.18, sat_keep=0.20)
    ox = ox * (0.58 + 0.42 * pillow[:, :, None]) + stitch[:, :, None] * 11.0
    return {
        "black_albedo": np.clip(blk, 0, 255),
        "oxblood_albedo": np.clip(ox, 0, 255),
        "normal": nrm_out,
        "rough": rgh_out,
        "ao": ao_out,
    }


def build_crimson_canopy_from_scan(scan: Dict[str, np.ndarray], size: int) -> Dict[str, np.ndarray]:
    """Composite architectural pleated acoustic canopy onto real photoscanned plush velvet/fabric."""
    alb_src = resize_arr(scan["albedo"], (size, size))
    nrm_src = resize_arr(scan["normal"], (size, size))
    rgh_src = remap_roughness(resize_arr(scan["rough"], (size, size)), 0.74, 0.94)
    ao_src  = resize_arr(scan["ao"], (size, size)) / 255.0

    _, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    pleat = 0.5 + 0.5 * np.sin(2.0 * np.pi * xx * 18.0)
    h_pleat = pleat * 0.65 + 0.08 * np.sin(2.0 * np.pi * xx * 54.0)
    nrm_pleat = height_to_normal(h_pleat, strength=5.0)
    nrm_out = blend_normals_whiteout(nrm_pleat, nrm_src, detail_wt=0.80)

    alb_red = grade_rgb_target(alb_src, (108.0, 14.0, 20.0), contrast=1.12, sat_keep=0.22)
    alb_out = alb_red * (0.76 + 0.24 * pleat[:, :, None])
    ao_out = np.clip(ao_src * (0.58 + 0.42 * pleat[:, :, None]), 0.30, 1.0) * 255.0
    return {"albedo": alb_out, "normal": nrm_out, "rough": rgh_src, "ao": ao_out}


def build_perf_panel_from_scan(scan: Dict[str, np.ndarray], size: int) -> Dict[str, np.ndarray]:
    """Composite architectural chamfered acoustic perforations onto real photoscanned brushed metal."""
    alb_src = resize_arr(scan["albedo"], (size, size))
    nrm_src = resize_arr(scan["normal"], (size, size))
    rgh_src = remap_roughness(resize_arr(scan["rough"], (size, size)), 0.24, 0.44)

    py, px = np.mgrid[0:size, 0:size].astype(np.float32) / size
    grid_n = 24.0
    gy_c = py * grid_n
    gx_c = px * grid_n + (np.floor(gy_c) % 2) * 0.5
    dist = np.sqrt(((gx_c - np.floor(gx_c)) - 0.5) ** 2 + ((gy_c - np.floor(gy_c)) - 0.5) ** 2)
    hole_depth = np.clip((0.315 - dist) / 0.06, 0.0, 1.0)
    hole_mask = np.clip((0.273 - dist) / 0.036, 0.0, 1.0)

    nrm_holes = height_to_normal(1.0 - hole_depth ** 1.4, strength=7.0)
    nrm_out = blend_normals_whiteout(nrm_holes, nrm_src, detail_wt=0.65)
    metal_alb = grade_rgb_target(alb_src, (154.0, 126.0, 96.0), contrast=1.15, sat_keep=0.18)
    felt_col = np.array([15.0, 14.0, 17.0], dtype=np.float32)[None, None, :]
    alb_out = metal_alb * (1.0 - hole_mask[:, :, None]) + felt_col * hole_mask[:, :, None]
    rgh_out = rgh_src * (1.0 - hole_mask[:, :, None]) + (0.94 * 255.0) * hole_mask[:, :, None]
    ao_f = np.clip(1.0 - hole_mask * 0.78 - (hole_depth * (1.0 - hole_mask)) * 0.22, 0.16, 1.0) * 255.0
    return {"albedo": alb_out, "normal": nrm_out, "rough": rgh_out, "ao": np.stack([ao_f] * 3, axis=-1)}


def build_speaker_grille_from_scan(scan: Dict[str, np.ndarray], size: int) -> Dict[str, np.ndarray]:
    """Composite hexagonal pro-cinema speaker mesh + woofer/horn depth onto real brushed dark steel."""
    gw = max(512, size // 2)
    gh = int(round(gw * 1.5))
    alb_src = resize_arr(scan["albedo"], (gw, gh))
    nrm_src = resize_arr(scan["normal"], (gw, gh))
    rgh_src = remap_roughness(resize_arr(scan["rough"], (gw, gh)), 0.34, 0.54)

    gy, gx = np.mgrid[0:gh, 0:gw].astype(np.float32)
    u_g = gx / gw
    v_g = gy / gh
    cell_px = gw / 64.0
    hex_y = gy / cell_px
    hex_x = gx / cell_px + (np.floor(hex_y) % 2) * 0.5
    hd = np.sqrt(((hex_x - np.floor(hex_x)) - 0.5) ** 2 + ((hex_y - np.floor(hex_y)) - 0.5) ** 2)
    mesh_hole = np.clip((0.36 - hd) / 0.08, 0.0, 1.0)
    frame = ((u_g < 0.06) | (u_g > 0.94) | (v_g < 0.045) | (v_g > 0.955)).astype(np.float32)
    mesh_hole *= (1.0 - frame)

    r_woof = np.sqrt(((u_g - 0.5) / 0.33) ** 2 + ((v_g - 0.67) / 0.22) ** 2)
    woofer = np.clip(1.0 - r_woof, 0, 1) * 0.55 + np.exp(-((r_woof - 0.25) / 0.07) ** 2) * 0.35 + np.exp(-((r_woof - 0.95) / 0.06) ** 2) * 0.5
    horn = np.clip(1.0 - np.maximum(np.abs(u_g - 0.5) / 0.28, np.abs(v_g - 0.24) / 0.11), 0, 1)
    backing = 12.0 + woofer * 20.0 + horn * 15.0

    nrm_mesh = height_to_normal((1.0 - mesh_hole) * 0.9 + frame * 0.15, strength=6.5)
    nrm_out = blend_normals_whiteout(nrm_mesh, nrm_src, detail_wt=0.55)
    steel_alb = grade_rgb_target(alb_src, (54.0, 56.0, 61.0), contrast=1.1, sat_keep=0.10)
    alb_out = steel_alb * (1.0 - mesh_hole[:, :, None]) + backing[:, :, None] * mesh_hole[:, :, None]
    rgh_out = rgh_src * (1.0 - mesh_hole[:, :, None]) + (0.92 * 255.0) * mesh_hole[:, :, None]
    ao_f = np.clip(1.0 - mesh_hole * 0.72, 0.20, 1.0) * 255.0
    return {"albedo": alb_out, "normal": nrm_out, "rough": rgh_out, "ao": np.stack([ao_f] * 3, axis=-1)}


def build_sconce_glass_from_scan(scan: Dict[str, np.ndarray], size: int) -> Dict[str, np.ndarray]:
    """Composite seamless cylindrical fluted reeded alabaster glass onto real mineral frost scan."""
    sw = max(256, size // 4)
    sh = size
    alb_src = neutralize_albedo(resize_arr(scan["albedo"], (sw, sh)), target_mean=225.0, contrast=0.65, keep_chroma=0.05)
    nrm_src = resize_arr(scan["normal"], (sw, sh))

    sy, sx = np.mgrid[0:sh, 0:sw].astype(np.float32)
    su = sx / sw
    sv = sy / sh
    flute_h = (0.5 - 0.5 * np.cos(2.0 * np.pi * su * 14.0)) ** 0.62
    nrm_flute = height_to_normal(flute_h * 0.88, strength=6.5)
    nrm_out = blend_normals_whiteout(nrm_flute, nrm_src, detail_wt=0.35)

    vert_glow = 0.62 + 0.38 * (np.sin(np.pi * sv) ** 0.75)
    flute_shade = 0.84 + 0.16 * flute_h
    tint = np.array([1.0, 0.89, 0.72], dtype=np.float32)[None, None, :]
    alb_out = np.clip(alb_src * tint * (vert_glow * flute_shade)[:, :, None], 0.0, 255.0)
    return {"albedo": alb_out, "normal": nrm_out}




def build_nappa_perf_from_scan(scan: Dict[str, np.ndarray], size: int) -> Dict[str, np.ndarray]:
    """Composite perforated IMAX/Sphere tech nappa leather pinholes onto REAL photoscanned leather."""
    alb_src = neutralize_albedo(resize_arr(scan["albedo"], (size, size)), target_mean=190.0, contrast=1.18, keep_chroma=0.04)
    nrm_src = resize_arr(scan["normal"], (size, size))
    rgh_src = remap_roughness(resize_arr(scan["rough"], (size, size)), 0.40, 0.66)
    ao_src  = resize_arr(scan["ao"], (size, size)) / 255.0

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    p_grid = 40.0
    gy_c = yy * p_grid
    gx_c = xx * p_grid + (np.floor(gy_c) % 2) * 0.5
    p_dist = np.sqrt(((gx_c - np.floor(gx_c)) - 0.5) ** 2 + ((gy_c - np.floor(gy_c)) - 0.5) ** 2)
    hole_mask = np.clip((0.185 - p_dist) / 0.045, 0.0, 1.0)
    hole_rim  = np.clip((0.255 - p_dist) / 0.070, 0.0, 1.0)

    nrm_holes = height_to_normal(1.0 - (hole_rim ** 1.3) * 0.85, strength=6.8)
    nrm_out = blend_normals_whiteout(nrm_holes, nrm_src, detail_wt=0.90)
    alb_out = alb_src * (1.0 - hole_mask[:, :, None] * 0.72) - (hole_rim * (1.0 - hole_mask))[:, :, None] * 18.0
    rgh_out = rgh_src * (1.0 - hole_mask[:, :, None]) + (0.95 * 255.0) * hole_mask[:, :, None]
    ao_out  = np.clip(ao_src * (1.0 - hole_mask[:, :, None] * 0.72 - (hole_rim * (1.0 - hole_mask))[:, :, None] * 0.20), 0.18, 1.0) * 255.0
    return {"albedo": np.clip(alb_out, 0, 255), "normal": nrm_out, "rough": rgh_out, "ao": ao_out}


def build_wool_herringbone_from_scan(scan: Dict[str, np.ndarray], size: int) -> Dict[str, np.ndarray]:
    """Composite Nordic arthouse herringbone wool twill onto REAL photoscanned woven fabric."""
    alb_src = neutralize_albedo(resize_arr(scan["albedo"], (size, size)), target_mean=184.0, contrast=1.18, keep_chroma=0.06)
    nrm_src = resize_arr(scan["normal"], (size, size))
    rgh_src = remap_roughness(resize_arr(scan["rough"], (size, size)), 0.82, 0.98)
    ao_src  = resize_arr(scan["ao"], (size, size)) / 255.0

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    col_x = xx * 16.0
    col_idx = np.floor(col_x)
    local_x = col_x - col_idx
    dir_sign = np.where((col_idx % 2) == 0, 1.0, -1.0)
    twill = 0.5 + 0.5 * np.sin((yy * 48.0 + dir_sign * local_x * 3.0) * 2.0 * np.pi)
    warp = 0.5 + 0.5 * np.sin(2.0 * np.pi * xx * 192.0)
    weft = 0.5 + 0.5 * np.sin(2.0 * np.pi * yy * 192.0)
    yarn = twill * (0.65 + 0.35 * warp) + (1.0 - twill) * (0.35 + 0.30 * weft)

    nrm_weave = height_to_normal(yarn * 0.65, strength=6.2)
    nrm_out = blend_normals_whiteout(nrm_weave, nrm_src, detail_wt=0.80)
    alb_out = np.clip(alb_src * (0.86 + 0.26 * yarn[:, :, None]), 85.0, 240.0)
    ao_out  = np.clip(ao_src * (0.66 + 0.34 * yarn[:, :, None]), 0.28, 1.0) * 255.0
    return {"albedo": alb_out, "normal": nrm_out, "rough": rgh_src, "ao": ao_out}


# ──────────────────────────── Main Pipeline ────────────────────────────

def run_pipeline(size: int, only_filter: Optional[str], do_backup: bool) -> int:
    if not TEX_DIR.exists():
        print(f"ERROR: texture directory not found: {TEX_DIR}")
        return 1

    if do_backup and not BACKUP_DIR.exists():
        print(f"[Backup] Saving original textures to {BACKUP_DIR} ...")
        shutil.copytree(TEX_DIR, BACKUP_DIR)

    small = max(512, size // 2)
    scan_cache: Dict[str, Optional[Dict[str, np.ndarray]]] = {}

    def get_scan(key: str, ph: List[str], acg: List[str], kw: str, req_sz: int) -> Optional[Dict[str, np.ndarray]]:
        if key not in scan_cache:
            scan_cache[key] = fetch_best_scan(key, ph, acg, kw, req_sz)
        return scan_cache[key]

    def want(name: str) -> bool:
        return (not only_filter) or (only_filter.lower() in name.lower())

    ok_count = 0
    skip_count = 0

    def record(ok: bool) -> None:
        nonlocal ok_count, skip_count
        if ok:
            ok_count += 1
        else:
            skip_count += 1

    # ── 1. cinema/velvet_seat (theme-neutralized real plush velvet photoscan for Classic/Emerald/Midnight) ──
    if want("velvet_seat"):
        print("\n[1/20] cinema/velvet_seat (real velvet fabric photoscan, deep theme-neutralized)")
        s = get_scan("velvet", ["fabric_pattern_07", "beige_wall_001"], ["Fabric030", "Fabric055", "Fabric061", "Fabric036"], "velvet fabric", size)
        if s:
            save_jpg(neutralize_albedo(resize_arr(s["albedo"], (size, size)), 192.0, 1.22, 0.04), "cinema/velvet_seat_albedo.jpg", 90)
            save_jpg(scale_normal(resize_arr(s["normal"], (size, size)), 1.25), "cinema/velvet_seat_normal.jpg", 92)
            save_jpg(remap_roughness(resize_arr(s["rough"], (size, size)), 0.78, 0.96), "cinema/velvet_seat_rough.jpg", 88)
            save_jpg(resize_arr(s["ao"], (size, size)), "cinema/velvet_seat_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 1b. cinema/seat_nappa_perf (perforated nappa leather for IMAX GT & Sphere) ──
    if want("seat_nappa_perf"):
        print("\n[1b/20] cinema/seat_nappa_perf (real leather photoscan + perforated tech nappa)")
        s = get_scan("leather", ["brown_leather", "leather_red_02"], ["Leather027", "Leather034", "Leather028", "Leather025"], "leather", size)
        if s:
            out = build_nappa_perf_from_scan(s, size)
            save_jpg(out["albedo"], "cinema/seat_nappa_perf_albedo.jpg", 90)
            save_jpg(out["normal"], "cinema/seat_nappa_perf_normal.jpg", 92)
            save_jpg(out["rough"],  "cinema/seat_nappa_perf_rough.jpg", 88)
            save_jpg(out["ao"],     "cinema/seat_nappa_perf_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 1c. cinema/seat_fullgrain (full-grain semi-matte leather for Noir) ──
    if want("seat_fullgrain"):
        print("\n[1c/20] cinema/seat_fullgrain (real full-grain leather photoscan for Noir)")
        s = get_scan("leather", ["brown_leather", "leather_red_02"], ["Leather027", "Leather034", "Leather028", "Leather025"], "leather", size)
        if s:
            save_jpg(neutralize_albedo(resize_arr(s["albedo"], (size, size)), 184.0, 1.25, 0.05), "cinema/seat_fullgrain_albedo.jpg", 90)
            save_jpg(scale_normal(resize_arr(s["normal"], (size, size)), 1.20), "cinema/seat_fullgrain_normal.jpg", 92)
            save_jpg(remap_roughness(resize_arr(s["rough"], (size, size)), 0.36, 0.66), "cinema/seat_fullgrain_rough.jpg", 88)
            save_jpg(resize_arr(s["ao"], (size, size)), "cinema/seat_fullgrain_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 1d. cinema/seat_wool_weave (Nordic herringbone bouclé wool for Ivory/Arthouse) ──
    if want("seat_wool_weave"):
        print("\n[1d/20] cinema/seat_wool_weave (real woven fabric photoscan + Nordic herringbone wool)")
        s = get_scan("velvet", ["fabric_pattern_07", "beige_wall_001"], ["Fabric030", "Fabric055", "Fabric061"], "wool fabric", size)
        if s:
            out = build_wool_herringbone_from_scan(s, size)
            save_jpg(out["albedo"], "cinema/seat_wool_weave_albedo.jpg", 90)
            save_jpg(out["normal"], "cinema/seat_wool_weave_normal.jpg", 92)
            save_jpg(out["rough"],  "cinema/seat_wool_weave_rough.jpg", 88)
            save_jpg(out["ao"],     "cinema/seat_wool_weave_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 2. cinema/cinema_carpet (theme-neutralized real tufted carpet photoscan) ──
    if want("cinema_carpet"):
        print("\n[2/17] cinema/cinema_carpet (real carpet photoscan, theme-neutralized)")
        s = get_scan("carpet", ["dirty_carpet"], ["Carpet012", "Carpet016", "Carpet008", "Carpet004"], "carpet", size)
        if s:
            save_jpg(neutralize_albedo(resize_arr(s["albedo"], (size, size)), 184.0, 1.08, 0.06), "cinema/cinema_carpet_albedo.jpg", 90)
            save_jpg(scale_normal(resize_arr(s["normal"], (size, size)), 1.05), "cinema/cinema_carpet_normal.jpg", 92)
            save_jpg(remap_roughness(resize_arr(s["rough"], (size, size)), 0.84, 0.98), "cinema/cinema_carpet_rough.jpg", 88)
            save_jpg(resize_arr(s["ao"], (size, size)), "cinema/cinema_carpet_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 3. cinema/plaster_wall (theme-neutralized real architectural plaster photoscan) ──
    if want("plaster_wall"):
        print("\n[3/17] cinema/plaster_wall (real plaster photoscan, theme-neutralized)")
        s = get_scan("plaster", ["plastered_wall", "plastered_wall_02", "painted_plaster_wall"], ["Plaster003", "Plaster007", "Plaster001"], "plaster", size)
        if s:
            save_jpg(neutralize_albedo(resize_arr(s["albedo"], (size, size)), 194.0, 0.95, 0.05), "cinema/plaster_wall_albedo.jpg", 90)
            save_jpg(scale_normal(resize_arr(s["normal"], (size, size)), 0.85), "cinema/plaster_wall_normal.jpg", 92)
            save_jpg(remap_roughness(resize_arr(s["rough"], (size, size)), 0.80, 0.96), "cinema/plaster_wall_rough.jpg", 88)
            save_jpg(resize_arr(s["ao"], (size, size)), "cinema/plaster_wall_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 4. cinema/ceiling_grid (real mineral plaster + recessed acoustic T-bar grid) ──
    if want("ceiling_grid"):
        print("\n[4/17] cinema/ceiling_grid (real acoustic tile scan + recessed T-bar grid)")
        s = get_scan("plaster", ["plastered_wall_02", "plastered_wall"], ["Plaster002", "Plaster003", "Concrete034"], "plaster", size)
        if s:
            out = build_ceiling_grid_from_scan(s, size)
            save_jpg(out["albedo"], "cinema/ceiling_grid_albedo.jpg", 90)
            save_jpg(out["normal"], "cinema/ceiling_grid_normal.jpg", 92)
            save_jpg(out["rough"],  "cinema/ceiling_grid_rough.jpg", 88)
            save_jpg(out["ao"],     "cinema/ceiling_grid_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 5. cinema/dark_wood (real photoscanned dark espresso walnut wood) ──
    if want("dark_wood"):
        print("\n[5/17] cinema/dark_wood (real dark walnut photoscan)")
        s = get_scan("dark_wood", ["dark_wood", "rosewood_veneer1", "wood_table_001"], ["Wood066", "Wood051", "Wood049", "Wood067"], "dark wood", size)
        if s:
            save_jpg(grade_rgb_target(resize_arr(s["albedo"], (size, size)), (60.0, 38.0, 25.0), 1.12, 0.45), "cinema/dark_wood_albedo.jpg", 90)
            save_jpg(scale_normal(resize_arr(s["normal"], (size, size)), 1.0), "cinema/dark_wood_normal.jpg", 92)
            save_jpg(remap_roughness(resize_arr(s["rough"], (size, size)), 0.36, 0.68), "cinema/dark_wood_rough.jpg", 88)
            save_jpg(resize_arr(s["ao"], (size, size)), "cinema/dark_wood_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 6. cinema/leather_arm (real photoscanned supple dark charcoal leather) ──
    if want("leather_arm"):
        print("\n[6/17] cinema/leather_arm (real pebble leather photoscan)")
        s = get_scan("leather", ["brown_leather", "leather_red_02"], ["Leather027", "Leather034", "Leather028", "Leather025"], "leather", size)
        if s:
            save_jpg(grade_rgb_target(resize_arr(s["albedo"], (small, small)), (42.0, 42.0, 45.0), 1.15, 0.14), "cinema/leather_arm_albedo.jpg", 90)
            save_jpg(scale_normal(resize_arr(s["normal"], (small, small)), 1.05), "cinema/leather_arm_normal.jpg", 92)
            save_jpg(remap_roughness(resize_arr(s["rough"], (small, small)), 0.38, 0.68), "cinema/leather_arm_rough.jpg", 88)
            save_jpg(resize_arr(s["ao"], (small, small)), "cinema/leather_arm_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 7. cinema/brushed_metal (real photoscanned brushed stainless/brass metal) ──
    if want("brushed_metal"):
        print("\n[7/17] cinema/brushed_metal (real brushed metal photoscan)")
        s = get_scan("metal", ["metal_plate", "blue_metal_plate"], ["Metal032", "Metal049A", "Metal038", "Metal009"], "brushed metal", size)
        if s:
            save_jpg(neutralize_albedo(resize_arr(s["albedo"], (small, small)), 208.0, 1.08, 0.06), "cinema/brushed_metal_albedo.jpg", 90)
            save_jpg(scale_normal(resize_arr(s["normal"], (small, small)), 0.90), "cinema/brushed_metal_normal.jpg", 92)
            save_jpg(remap_roughness(resize_arr(s["rough"], (small, small)), 0.22, 0.46), "cinema/brushed_metal_rough.jpg", 88)
            save_jpg(resize_arr(s["ao"], (small, small)), "cinema/brushed_metal_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 8. cinema/speaker_cab (textured black polyurea/Warnex cabinet paint) ──
    if want("speaker_cab"):
        print("\n[8/17] cinema/speaker_cab (real bumpy stipple cabinet coating)")
        s = get_scan("asphalt", ["asphalt_02", "concrete_wall_008"], ["Asphalt012", "Concrete033", "Plaster004"], "asphalt", small)
        if s:
            save_jpg(grade_rgb_target(resize_arr(s["albedo"], (small, small)), (24.0, 25.0, 28.0), 1.18, 0.08), "cinema/speaker_cab_albedo.jpg", 90)
            save_jpg(scale_normal(resize_arr(s["normal"], (small, small)), 1.05), "cinema/speaker_cab_normal.jpg", 92)
            save_jpg(remap_roughness(resize_arr(s["rough"], (small, small)), 0.65, 0.90), "cinema/speaker_cab_rough.jpg", 88)
            save_jpg(resize_arr(s["ao"], (small, small)), "cinema/speaker_cab_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 9. cinema/speaker_grille (real dark metal + hex mesh + woofer/horn) ──
    if want("speaker_grille"):
        print("\n[9/17] cinema/speaker_grille (real metal base + pro acoustic hex grille)")
        s = get_scan("metal", ["metal_plate", "blue_metal_plate"], ["Metal032", "Metal049A", "Metal038"], "brushed metal", size)
        if s:
            out = build_speaker_grille_from_scan(s, size)
            save_jpg(out["albedo"], "cinema/speaker_grille_albedo.jpg", 90)
            save_jpg(out["normal"], "cinema/speaker_grille_normal.jpg", 92)
            save_jpg(out["rough"],  "cinema/speaker_grille_rough.jpg", 88)
            save_jpg(out["ao"],     "cinema/speaker_grille_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 10. cinema/sconce_glass (real alabaster micro-frost + cylindrical glass flutes) ──
    if want("sconce_glass"):
        print("\n[10/17] cinema/sconce_glass (real frosted mineral grain + fluted glass)")
        s = get_scan("plaster", ["plastered_wall", "plastered_wall_02"], ["Plaster003", "Marble006"], "plaster", size)
        if s:
            out = build_sconce_glass_from_scan(s, size)
            save_jpg(out["albedo"], "cinema/sconce_glass_albedo.jpg", 90)
            save_jpg(out["normal"], "cinema/sconce_glass_normal.jpg", 92)
            record(True)
        else:
            record(False)

    # ── 11. lounge/brick (real heritage aged dark brick photoscan) ──
    if want("brick"):
        print("\n[11/17] lounge/brick (real heritage red-brown brick photoscan)")
        s = get_scan("brick", ["red_brick", "brick_wall_001", "medieval_red_brick"], ["Bricks075A", "Bricks059", "Bricks079", "Bricks051"], "red brick", size)
        if s:
            save_jpg(grade_rgb_target(resize_arr(s["albedo"], (size, size)), (64.0, 36.0, 28.0), 1.15, 0.55), "lounge/brick_albedo.jpg", 90)
            save_jpg(scale_normal(resize_arr(s["normal"], (size, size)), 1.15), "lounge/brick_normal.jpg", 92)
            save_jpg(remap_roughness(resize_arr(s["rough"], (size, size)), 0.78, 0.98), "lounge/brick_rough.jpg", 88)
            save_jpg(resize_arr(s["ao"], (size, size)), "lounge/brick_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 12. lounge/marble (real veined marble -> Nero Marquina black & antique gold) ──
    if want("marble"):
        print("\n[12/17] lounge/marble (real veined marble photoscan -> Nero Marquina Gold)")
        s = get_scan("marble", ["marble_01"], ["Marble016", "Marble012", "Marble021", "Marble006"], "marble", size)
        if s:
            alb_m, rgh_m = grade_nero_marquina_marble(resize_arr(s["albedo"], (size, size)), resize_arr(s["rough"], (size, size)))
            save_jpg(alb_m, "lounge/marble_albedo.jpg", 90)
            save_jpg(scale_normal(resize_arr(s["normal"], (size, size)), 0.75), "lounge/marble_normal.jpg", 92)
            save_jpg(rgh_m, "lounge/marble_rough.jpg", 88)
            save_jpg(resize_arr(s["ao"], (size, size)), "lounge/marble_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 13. lounge/walnut (real smoked American walnut paneling photoscan) ──
    if want("walnut"):
        print("\n[13/17] lounge/walnut (real smoked walnut wood photoscan)")
        s = get_scan("walnut", ["wood_table_001", "rosewood_veneer1", "dark_wood", "fine_grained_wood"], ["Wood058", "Wood066", "Wood051", "Wood049"], "walnut wood", size)
        if s:
            save_jpg(grade_rgb_target(resize_arr(s["albedo"], (size, size)), (78.0, 49.0, 31.0), 1.15, 0.50), "lounge/walnut_albedo.jpg", 90)
            save_jpg(scale_normal(resize_arr(s["normal"], (size, size)), 1.0), "lounge/walnut_normal.jpg", 92)
            save_jpg(remap_roughness(resize_arr(s["rough"], (size, size)), 0.32, 0.62), "lounge/walnut_rough.jpg", 88)
            save_jpg(resize_arr(s["ao"], (size, size)), "lounge/walnut_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 14. chanel/crimson_carpet (real plush carpet -> Chanel crimson red) ──
    if want("crimson_carpet"):
        print("\n[14/17] chanel/crimson_carpet (real plush carpet photoscan -> Chanel Crimson)")
        s = get_scan("carpet", ["dirty_carpet"], ["Carpet012", "Carpet008", "Carpet016"], "carpet", size)
        if s:
            save_jpg(grade_rgb_target(resize_arr(s["albedo"], (size, size)), (118.0, 16.0, 20.0), 1.15, 0.22), "chanel/crimson_carpet_albedo.jpg", 90)
            save_jpg(scale_normal(resize_arr(s["normal"], (size, size)), 1.05), "chanel/crimson_carpet_normal.jpg", 92)
            save_jpg(remap_roughness(resize_arr(s["rough"], (size, size)), 0.84, 0.98), "chanel/crimson_carpet_rough.jpg", 88)
            save_jpg(resize_arr(s["ao"], (size, size)), "chanel/crimson_carpet_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 15. chanel/vault_concrete (real architectural dark concrete vault photoscan) ──
    if want("vault_concrete"):
        print("\n[15/17] chanel/vault_concrete (real architectural concrete photoscan)")
        s = get_scan("concrete", ["concrete_wall_008", "concrete_wall_007", "raw_plank_wall"], ["Concrete034", "Concrete042A", "Concrete031", "Concrete019"], "concrete wall", size)
        if s:
            save_jpg(grade_rgb_target(resize_arr(s["albedo"], (size, size)), (49.0, 50.0, 53.0), 1.12, 0.16), "chanel/vault_concrete_albedo.jpg", 90)
            save_jpg(scale_normal(resize_arr(s["normal"], (size, size)), 1.05), "chanel/vault_concrete_normal.jpg", 92)
            save_jpg(remap_roughness(resize_arr(s["rough"], (size, size)), 0.80, 0.98), "chanel/vault_concrete_rough.jpg", 88)
            save_jpg(resize_arr(s["ao"], (size, size)), "chanel/vault_concrete_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 16. chanel/quilted_leather (real lambskin photoscan + Chanel matelasse diamond & stitches) ──
    if want("quilted"):
        print("\n[16/17] chanel/quilted_leather (real leather photoscan + matelasse diamond sculpting)")
        s = get_scan("leather", ["brown_leather", "leather_red_02"], ["Leather027", "Leather034", "Leather028"], "leather", size)
        if s:
            out = build_quilted_leather_from_scan(s, size)
            save_jpg(out["black_albedo"],   "chanel/quilted_black_albedo.jpg", 90)
            save_jpg(out["oxblood_albedo"], "chanel/quilted_oxblood_albedo.jpg", 90)
            save_jpg(out["normal"],         "chanel/quilted_leather_normal.jpg", 92)
            save_jpg(out["rough"],          "chanel/quilted_leather_rough.jpg", 88)
            save_jpg(out["ao"],             "chanel/quilted_leather_ao.jpg", 86)
            record(True)
        else:
            record(False)

    # ── 17. chanel/crimson_canopy + chanel/perf_panel ──
    if want("crimson_canopy"):
        print("\n[17a/17] chanel/crimson_canopy (real plush fabric photoscan + acoustic pleating)")
        s = get_scan("velvet", ["fabric_pattern_07"], ["Fabric030", "Fabric055", "Carpet008"], "velvet fabric", size)
        if s:
            out = build_crimson_canopy_from_scan(s, size)
            save_jpg(out["albedo"], "chanel/crimson_canopy_albedo.jpg", 90)
            save_jpg(out["normal"], "chanel/crimson_canopy_normal.jpg", 92)
            save_jpg(out["rough"],  "chanel/crimson_canopy_rough.jpg", 88)
            save_jpg(out["ao"],     "chanel/crimson_canopy_ao.jpg", 86)
            record(True)
        else:
            record(False)

    if want("perf_panel"):
        print("\n[17b/17] chanel/perf_panel (real brushed metal photoscan + chamfered acoustic holes)")
        s = get_scan("metal", ["metal_plate", "blue_metal_plate"], ["Metal032", "Metal049A", "Metal038"], "brushed metal", size)
        if s:
            out = build_perf_panel_from_scan(s, size)
            save_jpg(out["albedo"], "chanel/perf_panel_albedo.jpg", 90)
            save_jpg(out["normal"], "chanel/perf_panel_normal.jpg", 92)
            save_jpg(out["rough"],  "chanel/perf_panel_rough.jpg", 88)
            save_jpg(out["ao"],     "chanel/perf_panel_ao.jpg", 86)
            record(True)
        else:
            record(False)

    total_bytes = sum(p.stat().st_size for p in TEX_DIR.rglob("*.jpg"))
    print("\n" + "=" * 68)
    print(f"DONE! Upgraded {ok_count} material sets (kept existing: {skip_count}).")
    print(f"Total texture bundle size: {total_bytes / (1024 * 1024):.2f} MB ({TEX_DIR})")
    print("Next step: run `python app.py` and hard-refresh (Ctrl+Shift+R) the cinema room!")
    print("=" * 68)
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch & calibrate CC0 photorealistic PBR textures for FilmicArchive Online Cinema.")
    parser.add_argument("--size", type=int, default=1024, choices=[512, 1024, 2048], help="Target resolution for main textures (default: 1024)")
    parser.add_argument("--only", type=str, default=None, help="Only process materials matching this substring (e.g. marble, velvet, quilted)")
    parser.add_argument("--no-backup", action="store_true", help="Do not back up existing textures to textures_backup/")
    args = parser.parse_args()
    t0 = time.time()
    rc = run_pipeline(args.size, args.only, not args.no_backup)
    print(f"Elapsed: {time.time() - t0:.1f}s")
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
