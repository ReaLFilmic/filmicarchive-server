# slides_parser.py — 온라인 시네마 프레젠테이션 파일 파서 (순수 Python 표준 라이브러리)
#
# 지원 형식:
#   - 이미지 : .jpg .jpeg .png .webp .gif (단일 및 다중 선택)
#   - PDF    : .pdf (원본 바이너리 보관 + 클라이언트 PDF.js 고해상도 캔버스 렌더링)
#   - PPTX   : .pptx (테마 색상 · 배경 · 배치 이미지 · 텍스트 박스 · 도형 · 표 · 발표자 노트 파싱)
#   - HWPX   : .hwpx (한글 OpenXML 본문 · 표 · 내장 이미지 추출 후 16:9 슬라이드 자동 페이지네이션)
#   - HWP    : .hwp  (한글 5.0 OLE2 복합 문서 순수 파이썬 파서 · 본문 · 내장 이미지 · PrvText 폴백)

import io
import os
import posixpath
import re
import secrets
import struct
import xml.etree.ElementTree as ET
import zipfile
import zlib


MAX_SLIDES = 200
MAX_TOTAL_BYTES = 35 * 1024 * 1024   # 업로드 총 용량 35 MB 제한
ALLOWED_IMG_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
MIME_BY_EXT = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".bmp": "image/bmp",
    ".svg": "image/svg+xml",
    ".pdf": "application/pdf",
}


def _natural_key(s):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", str(s or ""))]


def _clean_text(s):
    if not s:
        return ""
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", str(s))


def _ext_of(name):
    return os.path.splitext(str(name or "").strip())[1].lower()


def _detect_img_mime(data, fallback_name=""):
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith(b"BM"):
        return "image/bmp"
    if b"<svg" in data[:512].lower():
        return "image/svg+xml"
    ext = _ext_of(fallback_name)
    return MIME_BY_EXT.get(ext, "")


# ══════════════════════════════ 1. 이미지 ══════════════════════════════

def _parse_images(files):
    ordered = sorted(files, key=lambda x: _natural_key(x[0]))
    assets = {}
    slides = []
    for idx, (fname, data) in enumerate(ordered[:MAX_SLIDES]):
        mime = _detect_img_mime(data, fname)
        if not mime.startswith("image/"):
            continue
        aid = "img_%d" % idx
        assets[aid] = (data, mime)
        slides.append({
            "type": "image",
            "asset": aid,
            "label": os.path.basename(fname),
        })
    if not slides:
        raise ValueError("읽을 수 있는 이미지 파일이 없어요")
    title = os.path.splitext(os.path.basename(ordered[0][0]))[0]
    if len(slides) > 1:
        title = "%s 외 %d장" % (title[:60], len(slides) - 1)
    return {
        "mode": "images",
        "format": "IMAGE",
        "title": title[:120] or "이미지 프레젠테이션",
        "total": len(slides),
        "w": 1280,
        "h": 720,
        "slides": slides,
        "assets": assets,
    }


# ══════════════════════════════ 2. PDF ══════════════════════════════

def _estimate_pdf_pages(data):
    n = len(re.findall(rb"/Type\s*/Page\b(?!s)", data))
    if n <= 0:
        m = re.search(rb"/Count\s+(\d+)", data)
        if m:
            n = int(m.group(1))
    return max(1, min(MAX_SLIDES, n or 1))


def _parse_pdf(fname, data):
    if b"%PDF" not in data[:1024]:
        raise ValueError("올바른 PDF 파일이 아니에요")
    pages = _estimate_pdf_pages(data)
    title = os.path.splitext(os.path.basename(fname))[0][:120] or "PDF 발표 자료"
    return {
        "mode": "pdf",
        "format": "PDF",
        "title": title,
        "total": pages,
        "w": 1280,
        "h": 720,
        "slides": [],
        "assets": {"doc.pdf": (data, "application/pdf")},
    }


# ══════════════════════════════ 3. PPTX ══════════════════════════════

_NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"


def _local(tag):
    return tag.rsplit("}", 1)[-1] if "}" in tag else tag


def _read_rels(zf, rels_path):
    rels = {}
    if rels_path not in zf.namelist():
        return rels
    try:
        root = ET.fromstring(zf.read(rels_path))
    except Exception:
        return rels
    for el in root:
        if _local(el.tag) == "Relationship":
            rid = el.attrib.get("Id")
            tgt = el.attrib.get("Target", "")
            rtype = el.attrib.get("Type", "")
            if rid:
                rels[rid] = (tgt, rtype)
    return rels


def _resolve_zip_path(base_file, target):
    if not target or target.startswith(("http://", "https://", "mailto:")):
        return ""
    if target.startswith("/"):
        return target.lstrip("/")
    d = posixpath.dirname(base_file)
    return posixpath.normpath(posixpath.join(d, target))


def _apply_color_mods(hex_color, clr_el):
    if not hex_color or len(hex_color) != 6:
        return hex_color
    try:
        r = int(hex_color[0:2], 16)
        g = int(hex_color[2:4], 16)
        b = int(hex_color[4:6], 16)
    except ValueError:
        return hex_color
    for ch in clr_el:
        t = _local(ch.tag)
        val = ch.attrib.get("val")
        if val is None:
            continue
        try:
            f = int(val) / 100000.0
        except ValueError:
            continue
        if t == "tint":
            r = int(r * f + 255 * (1 - f))
            g = int(g * f + 255 * (1 - f))
            b = int(b * f + 255 * (1 - f))
        elif t in ("shade", "lumMod"):
            r, g, b = int(r * f), int(g * f), int(b * f)
        elif t == "lumOff":
            off = int(255 * f)
            r, g, b = r + off, g + off, b + off
    r = max(0, min(255, r))
    g = max(0, min(255, g))
    b = max(0, min(255, b))
    return "%02X%02X%02X" % (r, g, b)


def _extract_color(parent_el, theme_colors):
    if parent_el is None:
        return None
    for ch in parent_el:
        t = _local(ch.tag)
        if t == "srgbClr":
            v = ch.attrib.get("val", "")
            if len(v) == 6:
                return "#" + _apply_color_mods(v, ch)
        elif t == "schemeClr":
            key = ch.attrib.get("val", "")
            base_hex = theme_colors.get(key)
            if base_hex:
                return "#" + _apply_color_mods(base_hex, ch)
        elif t == "sysClr":
            v = ch.attrib.get("lastClr", "")
            if len(v) == 6:
                return "#" + _apply_color_mods(v, ch)
    return None


def _parse_theme_colors(zf):
    colors = {
        "dk1": "111111", "lt1": "FFFFFF", "dk2": "333333", "lt2": "F2F2F2",
        "accent1": "2F6FE4", "accent2": "E05A47", "accent3": "65A85C",
        "accent4": "8D6BD1", "accent5": "3FA7B8", "accent6": "E09F3E",
        "hlink": "2F6FE4", "folHlink": "7B4FA2",
    }
    theme_files = [n for n in zf.namelist() if n.startswith("ppt/theme/theme") and n.endswith(".xml")]
    if theme_files:
        try:
            root = ET.fromstring(zf.read(sorted(theme_files)[0]))
            for el in root.iter():
                if _local(el.tag) == "clrScheme":
                    for ch in el:
                        cname = _local(ch.tag)
                        for sub in ch:
                            st = _local(sub.tag)
                            if st == "srgbClr" and sub.attrib.get("val"):
                                colors[cname] = sub.attrib["val"]
                            elif st == "sysClr" and sub.attrib.get("lastClr"):
                                colors[cname] = sub.attrib["lastClr"]
                    break
        except Exception:
            pass
    colors["tx1"] = colors.get("dk1", "111111")
    colors["tx2"] = colors.get("dk2", "333333")
    colors["bg1"] = colors.get("lt1", "FFFFFF")
    colors["bg2"] = colors.get("lt2", "F2F2F2")
    return colors


def _register_rel_image(zf, rels, base_xml, rid, assets, asset_map):
    if not rid or rid not in rels:
        return None
    target, _ = rels[rid]
    zpath = _resolve_zip_path(base_xml, target)
    if not zpath or zpath not in zf.namelist():
        return None
    if zpath in asset_map:
        return asset_map[zpath]
    data = zf.read(zpath)
    mime = _detect_img_mime(data, zpath)
    if not mime.startswith("image/"):
        return None
    aid = "pimg_%d" % len(assets)
    assets[aid] = (data, mime)
    asset_map[zpath] = aid
    return aid


def _extract_fill(el, theme_colors, zf, rels, base_xml, assets, asset_map):
    if el is None:
        return None
    for ch in el:
        t = _local(ch.tag)
        if t == "noFill":
            return {"kind": "none"}
        if t == "solidFill":
            c = _extract_color(ch, theme_colors)
            if c:
                return {"kind": "solid", "color": c}
        if t == "gradFill":
            stops = []
            for gs in ch.iter():
                if _local(gs.tag) == "gs":
                    c = _extract_color(gs, theme_colors)
                    if c:
                        stops.append(c)
            if len(stops) >= 2:
                return {"kind": "grad", "colors": [stops[0], stops[-1]]}
            if len(stops) == 1:
                return {"kind": "solid", "color": stops[0]}
        if t == "blipFill":
            for b in ch.iter():
                if _local(b.tag) == "blip":
                    rid = b.attrib.get("{%s}embed" % _NS_R)
                    aid = _register_rel_image(zf, rels, base_xml, rid, assets, asset_map)
                    if aid:
                        return {"kind": "image", "asset": aid}
    return None


def _read_bg(xml_root, theme_colors, zf, rels, base_xml, assets, asset_map):
    for el in xml_root.iter():
        if _local(el.tag) == "bg":
            for ch in el:
                ct = _local(ch.tag)
                if ct == "bgPr":
                    f = _extract_fill(ch, theme_colors, zf, rels, base_xml, assets, asset_map)
                    if f and f.get("kind") != "none":
                        return f
                elif ct == "bgRef":
                    c = _extract_color(ch, theme_colors)
                    if c:
                        return {"kind": "solid", "color": c}
            break
    return None


def _extract_xfrm(el):
    for ch in el.iter():
        if _local(ch.tag) == "xfrm":
            off = ext = ch_off = ch_ext = None
            rot = 0.0
            if ch.attrib.get("rot"):
                try:
                    rot = int(ch.attrib["rot"]) / 60000.0
                except ValueError:
                    rot = 0.0
            for sub in ch:
                st = _local(sub.tag)
                if st == "off":
                    off = (int(sub.attrib.get("x", 0)), int(sub.attrib.get("y", 0)))
                elif st == "ext":
                    ext = (int(sub.attrib.get("cx", 0)), int(sub.attrib.get("cy", 0)))
                elif st == "chOff":
                    ch_off = (int(sub.attrib.get("x", 0)), int(sub.attrib.get("y", 0)))
                elif st == "chExt":
                    ch_ext = (int(sub.attrib.get("cx", 0)), int(sub.attrib.get("cy", 0)))
            if off and ext:
                return off[0], off[1], ext[0], ext[1], rot, ch_off, ch_ext
    return None


def _map_rect(x, y, w, h, tf):
    ox, oy, sx, sy = tf
    return ox + x * sx, oy + y * sy, w * sx, h * sy


def _parse_txbody(tx_el, theme_colors, slide_h_emu, is_title=False):
    paras = []
    valign = "top"
    for ch in tx_el:
        if _local(ch.tag) == "bodyPr":
            anc = ch.attrib.get("anchor", "t")
            valign = {"ctr": "center", "b": "bottom"}.get(anc, "top")
            break
    def_pt = 36.0 if is_title else 18.0
    for p_el in tx_el:
        if _local(p_el.tag) != "p":
            continue
        align = "left"
        bullet = ""
        lvl = 0
        p_def_pt = def_pt
        p_def_bold = is_title
        p_def_color = None
        for ch in p_el:
            if _local(ch.tag) == "pPr":
                al = ch.attrib.get("algn")
                align = {"ctr": "center", "r": "right", "just": "justify"}.get(al, "left")
                try:
                    lvl = int(ch.attrib.get("lvl", 0))
                except ValueError:
                    lvl = 0
                has_bu_none = False
                for sub in ch:
                    st = _local(sub.tag)
                    if st == "buNone":
                        has_bu_none = True
                    elif st == "buChar" and not has_bu_none:
                        bullet = sub.attrib.get("char", "•")
                    elif st == "buAutoNum" and not has_bu_none:
                        bullet = "•"
                    elif st == "defRPr":
                        if sub.attrib.get("sz"):
                            try:
                                p_def_pt = int(sub.attrib["sz"]) / 100.0
                            except ValueError:
                                pass
                        if sub.attrib.get("b") == "1":
                            p_def_bold = True
                        for sf in sub:
                            if _local(sf.tag) == "solidFill":
                                p_def_color = _extract_color(sf, theme_colors) or p_def_color
                break
        runs = []
        for ch in p_el:
            ct = _local(ch.tag)
            if ct == "r":
                r_pt = p_def_pt
                r_bold = p_def_bold
                r_ital = False
                r_under = False
                r_color = p_def_color
                t_val = ""
                for sub in ch:
                    st = _local(sub.tag)
                    if st == "rPr":
                        if sub.attrib.get("sz"):
                            try:
                                r_pt = int(sub.attrib["sz"]) / 100.0
                            except ValueError:
                                pass
                        if "b" in sub.attrib:
                            r_bold = sub.attrib.get("b") in ("1", "true")
                        if "i" in sub.attrib:
                            r_ital = sub.attrib.get("i") in ("1", "true")
                        if sub.attrib.get("u") and sub.attrib.get("u") != "none":
                            r_under = True
                        for sf in sub:
                            if _local(sf.tag) == "solidFill":
                                c = _extract_color(sf, theme_colors)
                                if c:
                                    r_color = c
                    elif st == "t" and sub.text:
                        t_val += sub.text
                if t_val:
                    slide_h_pt = max(200.0, slide_h_emu / 12700.0)
                    px = round(max(10.0, min(110.0, r_pt * (720.0 / slide_h_pt))), 1)
                    run_obj = {"t": _clean_text(t_val), "px": px}
                    if r_bold:
                        run_obj["b"] = 1
                    if r_ital:
                        run_obj["i"] = 1
                    if r_under:
                        run_obj["u"] = 1
                    if r_color:
                        run_obj["c"] = r_color
                    runs.append(run_obj)
            elif ct == "br":
                runs.append({"br": 1})
            elif ct == "fld":
                for sub in ch:
                    if _local(sub.tag) == "t" and sub.text:
                        slide_h_pt = max(200.0, slide_h_emu / 12700.0)
                        px = round(max(10.0, min(80.0, p_def_pt * (720.0 / slide_h_pt))), 1)
                        runs.append({"t": _clean_text(sub.text), "px": px})
        if runs:
            p_obj = {"a": align, "r": runs}
            if bullet:
                p_obj["bu"] = bullet
            if lvl > 0:
                p_obj["lvl"] = min(4, lvl)
            paras.append(p_obj)
    return paras, valign


def _parse_pptx_notes(zf, slide_path, slide_rels):
    for rid, (target, rtype) in slide_rels.items():
        if "notesSlide" in rtype or "notesSlide" in target:
            npath = _resolve_zip_path(slide_path, target)
            if npath and npath in zf.namelist():
                try:
                    nroot = ET.fromstring(zf.read(npath))
                    chunks = []
                    for sp in nroot.iter():
                        if _local(sp.tag) == "sp":
                            is_num = False
                            for ph in sp.iter():
                                if _local(ph.tag) == "ph" and ph.attrib.get("type") == "sldNum":
                                    is_num = True
                            if is_num:
                                continue
                            lines = []
                            for p in sp.iter():
                                if _local(p.tag) == "p":
                                    txt = "".join(t.text or "" for t in p.iter() if _local(t.tag) == "t").strip()
                                    if txt:
                                        lines.append(txt)
                            if lines:
                                chunks.append("\n".join(lines))
                    return _clean_text("\n".join(chunks)).strip()[:3000]
                except Exception:
                    return ""
    return ""


def _parse_pptx(fname, data):
    try:
        zf = zipfile.ZipFile(io.BytesIO(data), "r")
    except Exception:
        raise ValueError("손상되었거나 올바르지 않은 PPTX 파일이에요")

    with zf:
        names = set(zf.namelist())
        if "ppt/presentation.xml" not in names:
            raise ValueError("PPTX 프레젠테이션 구조를 찾을 수 없어요")

        theme_colors = _parse_theme_colors(zf)
        pres_root = ET.fromstring(zf.read("ppt/presentation.xml"))
        pres_rels = _read_rels(zf, "ppt/_rels/presentation.xml.rels")

        sld_w, sld_h = 12192000, 6858000
        for el in pres_root.iter():
            if _local(el.tag) == "sldSz":
                sld_w = max(1, int(el.attrib.get("cx", sld_w)))
                sld_h = max(1, int(el.attrib.get("cy", sld_h)))
                break

        slide_paths = []
        for el in pres_root.iter():
            if _local(el.tag) == "sldId":
                rid = el.attrib.get("{%s}id" % _NS_R)
                if rid and rid in pres_rels:
                    sp = _resolve_zip_path("ppt/presentation.xml", pres_rels[rid][0])
                    if sp in names:
                        slide_paths.append(sp)
        if not slide_paths:
            slide_paths = sorted(
                [n for n in names if re.match(r"^ppt/slides/slide\d+\.xml$", n)],
                key=_natural_key,
            )
        if not slide_paths:
            raise ValueError("PPTX 안에 슬라이드가 없어요")

        assets = {}
        asset_map = {}

        master_bg = None
        master_files = sorted([n for n in names if re.match(r"^ppt/slideMasters/slideMaster\d+\.xml$", n)])
        if master_files:
            mp = master_files[0]
            mrels = _read_rels(zf, posixpath.join(posixpath.dirname(mp), "_rels", posixpath.basename(mp) + ".rels"))
            try:
                master_bg = _read_bg(ET.fromstring(zf.read(mp)), theme_colors, zf, mrels, mp, assets, asset_map)
            except Exception:
                master_bg = None

        layout_bg_cache = {}
        slides = []

        for spath in slide_paths[:MAX_SLIDES]:
            sroot = ET.fromstring(zf.read(spath))
            srels = _read_rels(zf, posixpath.join(posixpath.dirname(spath), "_rels", posixpath.basename(spath) + ".rels"))

            bg = _read_bg(sroot, theme_colors, zf, srels, spath, assets, asset_map)
            if not bg:
                for rid, (tgt, rtype) in srels.items():
                    if "slideLayout" in rtype or "slideLayout" in tgt:
                        lp = _resolve_zip_path(spath, tgt)
                        if lp and lp in names:
                            if lp not in layout_bg_cache:
                                lrels = _read_rels(zf, posixpath.join(posixpath.dirname(lp), "_rels", posixpath.basename(lp) + ".rels"))
                                try:
                                    layout_bg_cache[lp] = _read_bg(ET.fromstring(zf.read(lp)), theme_colors, zf, lrels, lp, assets, asset_map)
                                except Exception:
                                    layout_bg_cache[lp] = None
                            bg = layout_bg_cache[lp]
                            break
            if not bg:
                bg = master_bg or {"kind": "solid", "color": "#FFFFFF"}

            items = []

            def walk_tree(tree_el, tf):
                for ch in tree_el:
                    ct = _local(ch.tag)
                    if ct == "grpSp":
                        xf = _extract_xfrm(ch)
                        if xf:
                            gx, gy, gw, gh, _, choff, chext = xf
                            nx, ny, nw, nh = _map_rect(gx, gy, gw, gh, tf)
                            if choff and chext and chext[0] > 0 and chext[1] > 0:
                                nsx = nw / float(chext[0])
                                nsy = nh / float(chext[1])
                                ntf = (nx - choff[0] * nsx, ny - choff[1] * nsy, nsx, nsy)
                            else:
                                ntf = tf
                            walk_tree(ch, ntf)
                        else:
                            walk_tree(ch, tf)
                    elif ct == "pic":
                        xf = _extract_xfrm(ch)
                        rid = None
                        for b in ch.iter():
                            if _local(b.tag) == "blip":
                                rid = b.attrib.get("{%s}embed" % _NS_R)
                                break
                        aid = _register_rel_image(zf, srels, spath, rid, assets, asset_map)
                        if xf and aid:
                            x, y, w, h, rot, _, _ = xf
                            mx, my, mw, mh = _map_rect(x, y, w, h, tf)
                            if mw > 0 and mh > 0:
                                obj = {
                                    "t": "img",
                                    "x": round(mx / sld_w * 100.0, 2),
                                    "y": round(my / sld_h * 100.0, 2),
                                    "w": round(mw / sld_w * 100.0, 2),
                                    "h": round(mh / sld_h * 100.0, 2),
                                    "asset": aid,
                                }
                                if abs(rot) > 0.5:
                                    obj["rot"] = round(rot, 1)
                                items.append(obj)
                    elif ct == "sp":
                        xf = _extract_xfrm(ch)
                        if not xf:
                            continue
                        x, y, w, h, rot, _, _ = xf
                        mx, my, mw, mh = _map_rect(x, y, w, h, tf)
                        if mw <= 0 or mh <= 0:
                            continue
                        is_title = False
                        for ph in ch.iter():
                            if _local(ph.tag) == "ph":
                                if ph.attrib.get("type") in ("title", "ctrTitle", "subTitle"):
                                    is_title = True
                        sp_pr = None
                        tx_body = None
                        for sub in ch:
                            st = _local(sub.tag)
                            if st == "spPr":
                                sp_pr = sub
                            elif st == "txBody":
                                tx_body = sub
                        fill = _extract_fill(sp_pr, theme_colors, zf, srels, spath, assets, asset_map) if sp_pr is not None else None
                        stroke = None
                        prst = "rect"
                        if sp_pr is not None:
                            for sub in sp_pr:
                                st = _local(sub.tag)
                                if st == "prstGeom" and sub.attrib.get("prst"):
                                    prst = sub.attrib["prst"]
                                elif st == "ln":
                                    sc = None
                                    for ln_ch in sub:
                                        if _local(ln_ch.tag) == "solidFill":
                                            sc = _extract_color(ln_ch, theme_colors)
                                    if sc:
                                        stroke = sc
                        paras, valign = _parse_txbody(tx_body, theme_colors, sld_h, is_title=is_title) if tx_body is not None else ([], "top")
                        has_fill = fill is not None and fill.get("kind") != "none"
                        if not paras and not has_fill and not stroke:
                            continue
                        obj = {
                            "t": "sp",
                            "x": round(mx / sld_w * 100.0, 2),
                            "y": round(my / sld_h * 100.0, 2),
                            "w": round(mw / sld_w * 100.0, 2),
                            "h": round(mh / sld_h * 100.0, 2),
                        }
                        if prst != "rect":
                            obj["prst"] = prst
                        if has_fill:
                            obj["fill"] = fill
                        if stroke:
                            obj["stroke"] = stroke
                        if paras:
                            obj["p"] = paras
                            if valign != "top":
                                obj["va"] = valign
                        if abs(rot) > 0.5:
                            obj["rot"] = round(rot, 1)
                        items.append(obj)
                    elif ct == "graphicFrame":
                        xf = _extract_xfrm(ch)
                        tbl_el = None
                        for sub in ch.iter():
                            if _local(sub.tag) == "tbl":
                                tbl_el = sub
                                break
                        if xf and tbl_el is not None:
                            x, y, w, h, _, _, _ = xf
                            mx, my, mw, mh = _map_rect(x, y, w, h, tf)
                            rows = []
                            for tr in tbl_el:
                                if _local(tr.tag) != "tr":
                                    continue
                                rcells = []
                                for tc in tr:
                                    if _local(tc.tag) != "tc":
                                        continue
                                    txt = " ".join(
                                        "".join(t.text or "" for t in p.iter() if _local(t.tag) == "t").strip()
                                        for p in tc.iter() if _local(p.tag) == "p"
                                    ).strip()
                                    cfill = None
                                    for sub in tc:
                                        if _local(sub.tag) == "tcPr":
                                            cf = _extract_fill(sub, theme_colors, zf, srels, spath, assets, asset_map)
                                            if cf and cf.get("kind") == "solid":
                                                cfill = cf["color"]
                                    cell_obj = {"t": _clean_text(txt)}
                                    if cfill:
                                        cell_obj["bg"] = cfill
                                    rcells.append(cell_obj)
                                if rcells:
                                    rows.append(rcells)
                            if rows:
                                items.append({
                                    "t": "tbl",
                                    "x": round(mx / sld_w * 100.0, 2),
                                    "y": round(my / sld_h * 100.0, 2),
                                    "w": round(mw / sld_w * 100.0, 2),
                                    "h": round(mh / sld_h * 100.0, 2),
                                    "rows": rows[:30],
                                })

            for el in sroot.iter():
                if _local(el.tag) == "spTree":
                    walk_tree(el, (0.0, 0.0, 1.0, 1.0))
                    break

            notes = _parse_pptx_notes(zf, spath, srels)
            slide_obj = {"type": "pptx", "bg": bg, "items": items}
            if notes:
                slide_obj["notes"] = notes
            slides.append(slide_obj)

        out_h = 720
        out_w = max(640, min(1600, round(out_h * (sld_w / float(sld_h)))))
        title = os.path.splitext(os.path.basename(fname))[0][:120] or "PPTX 프레젠테이션"
        return {
            "mode": "pptx",
            "format": "PPTX",
            "title": title,
            "total": len(slides),
            "w": out_w,
            "h": out_h,
            "slides": slides,
            "assets": assets,
        }


# ══════════════════════════════ 4. HWPX ══════════════════════════════

def _paginate_doc_blocks(doc_title, blocks):
    slides = []
    cur = []
    weight = 0.0
    MAX_W = 11.5

    def flush():
        nonlocal cur, weight
        if cur:
            slides.append({"type": "doc", "docTitle": doc_title, "blocks": cur})
            cur = []
            weight = 0.0

    for b in blocks:
        bt = b.get("t")
        if bt == "break":
            flush()
            continue
        if bt == "img":
            if cur and weight > 3.5:
                flush()
            cur.append(b)
            weight += 8.0
            if weight >= MAX_W:
                flush()
            continue
        if bt == "tbl":
            rows = b.get("rows") or []
            rw = min(10.0, 1.8 + len(rows) * 1.15)
            if cur and weight + rw > MAX_W:
                flush()
            cur.append(b)
            weight += rw
            if weight >= MAX_W:
                flush()
            continue
        txt = b.get("text", "")
        if not txt:
            continue
        if len(txt) > 420:
            sentences = re.split(r"(?<=[.!?。])\s+", txt)
            chunk = ""
            for sent in sentences:
                if chunk and len(chunk) + len(sent) > 360:
                    w = 1.1 + len(chunk) / 48.0
                    if cur and weight + w > MAX_W:
                        flush()
                    cur.append({"t": "p", "text": chunk.strip()})
                    weight += w
                    chunk = sent
                else:
                    chunk = (chunk + " " + sent).strip() if chunk else sent
            if chunk:
                w = 1.1 + len(chunk) / 48.0
                if cur and weight + w > MAX_W:
                    flush()
                cur.append({"t": "p", "text": chunk.strip()})
                weight += w
            continue

        w = (2.1 if bt == "h" else 1.0) + len(txt) / 48.0
        if cur and weight + w > MAX_W:
            flush()
        cur.append(b)
        weight += w
        if len(slides) >= MAX_SLIDES - 1 and weight >= MAX_W:
            break

    flush()
    if not slides:
        slides.append({
            "type": "doc",
            "docTitle": doc_title,
            "blocks": [{"t": "p", "text": "표시할 본문 내용이 없습니다."}],
        })
    return slides[:MAX_SLIDES]


def _parse_hwpx(fname, data):
    try:
        zf = zipfile.ZipFile(io.BytesIO(data), "r")
    except Exception:
        raise ValueError("손상되었거나 올바르지 않은 HWPX 파일이에요")

    with zf:
        names = zf.namelist()
        sec_files = sorted(
            [n for n in names if re.match(r"^Contents/section\d+\.xml$", n, re.I)],
            key=_natural_key,
        )
        if not sec_files:
            raise ValueError("HWPX 본문(section XML)을 찾을 수 없어요")

        assets = {}
        bin_by_id = {}
        for n in names:
            if n.startswith("BinData/"):
                raw = zf.read(n)
                mime = _detect_img_mime(raw, n)
                if mime.startswith("image/"):
                    aid = "himg_%d" % len(assets)
                    assets[aid] = (raw, mime)
                    stem = os.path.splitext(os.path.basename(n))[0]
                    bin_by_id[stem] = aid
                    bin_by_id[os.path.basename(n)] = aid

        blocks = []
        used_imgs = set()

        def extract_p_text(p_el):
            parts = []
            for sub in p_el.iter():
                st = _local(sub.tag)
                if st == "t" and sub.text:
                    parts.append(sub.text)
                elif st == "tab":
                    parts.append("  ")
                elif st == "lineBreak":
                    parts.append("\n")
            return _clean_text("".join(parts)).strip()

        for sf in sec_files:
            try:
                root = ET.fromstring(zf.read(sf))
            except Exception:
                continue
            for p_el in list(root):
                if _local(p_el.tag) != "p":
                    continue
                if p_el.attrib.get("pageBreak") == "1" and blocks:
                    blocks.append({"t": "break"})

                has_tbl = False
                for ch in p_el.iter():
                    ct = _local(ch.tag)
                    if ct == "tbl":
                        has_tbl = True
                        rows = []
                        for tr in ch:
                            if _local(tr.tag) != "tr":
                                continue
                            rcells = []
                            for tc in tr:
                                if _local(tc.tag) != "tc":
                                    continue
                                cell_txt = " ".join(
                                    extract_p_text(sub_p)
                                    for sub_p in tc.iter() if _local(sub_p.tag) == "p"
                                ).strip()
                                rcells.append({"t": cell_txt})
                            if rcells:
                                rows.append(rcells)
                        if rows:
                            blocks.append({"t": "tbl", "rows": rows[:25]})
                    elif ct == "img":
                        bid = ch.attrib.get("binaryItemIDRef", "")
                        aid = bin_by_id.get(bid)
                        if aid and aid not in used_imgs:
                            used_imgs.add(aid)
                            blocks.append({"t": "img", "asset": aid})

                if not has_tbl:
                    txt = extract_p_text(p_el)
                    if txt:
                        is_h = (len(txt) <= 46 and not txt.endswith((".", "다.", "요.", "까?"))) or bool(re.match(r"^(Q\d+\.|[0-9]{1,2}\.|[IVX]+\.)", txt))
                        blocks.append({"t": "h" if is_h else "p", "text": txt})

        if not blocks and "Preview/PrvText.txt" in names:
            prv = zf.read("Preview/PrvText.txt").decode("utf-8", errors="replace")
            for line in prv.splitlines():
                line = _clean_text(line).strip()
                if line:
                    blocks.append({"t": "p", "text": line})

        for aid in list(assets.keys()):
            if aid not in used_imgs and len(blocks) < 180:
                blocks.append({"t": "img", "asset": aid})

        title = os.path.splitext(os.path.basename(fname))[0][:120] or "HWPX 문서"
        slides = _paginate_doc_blocks(title, blocks)
        return {
            "mode": "doc",
            "format": "HWPX",
            "title": title,
            "total": len(slides),
            "w": 1280,
            "h": 720,
            "slides": slides,
            "assets": assets,
        }


# ══════════════════════════════ 5. HWP 5.0 (순수 파이썬 OLE2 파서) ══════════════════════════════

class _Ole2Reader:
    SIG = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"

    def __init__(self, data):
        if len(data) < 512 or data[:8] != self.SIG:
            raise ValueError("OLE2 복합 문서(HWP 5.0) 형식이 아니에요")
        self.data = data
        sec_shift = struct.unpack_from("<H", data, 30)[0]
        mini_shift = struct.unpack_from("<H", data, 32)[0]
        self.sec_size = 1 << sec_shift
        self.mini_size = 1 << mini_shift
        self.first_dir_sec = struct.unpack_from("<I", data, 48)[0]
        self.mini_cutoff = struct.unpack_from("<I", data, 56)[0]
        self.first_minifat_sec = struct.unpack_from("<I", data, 60)[0]
        self.num_minifat_secs = struct.unpack_from("<I", data, 64)[0]
        self.first_difat_sec = struct.unpack_from("<I", data, 68)[0]
        self.num_difat_secs = struct.unpack_from("<I", data, 72)[0]

        fat_secs = list(struct.unpack_from("<109I", data, 76))
        dif = self.first_difat_sec
        seen_dif = set()
        for _ in range(self.num_difat_secs):
            if dif >= 0xFFFFFFFA or dif in seen_dif:
                break
            seen_dif.add(dif)
            buf = self._read_sector(dif)
            cnt = self.sec_size // 4 - 1
            fat_secs.extend(struct.unpack_from("<%dI" % cnt, buf, 0))
            dif = struct.unpack_from("<I", buf, cnt * 4)[0]

        self.fat = []
        per_sec = self.sec_size // 4
        for s in fat_secs:
            if s >= 0xFFFFFFFA:
                continue
            buf = self._read_sector(s)
            if len(buf) == self.sec_size:
                self.fat.extend(struct.unpack_from("<%dI" % per_sec, buf, 0))

        dir_bytes = self._read_chain(self.first_dir_sec)
        self.entries = []
        for off in range(0, len(dir_bytes) - 127, 128):
            name_len = struct.unpack_from("<H", dir_bytes, off + 64)[0]
            etype = dir_bytes[off + 66]
            left_id, right_id, child_id = struct.unpack_from("<3i", dir_bytes, off + 68)
            start_sec = struct.unpack_from("<I", dir_bytes, off + 116)[0]
            size = struct.unpack_from("<Q", dir_bytes, off + 120)[0]
            if self.sec_size == 512:
                size &= 0xFFFFFFFF
            raw_name = dir_bytes[off : off + max(0, min(64, name_len - 2))]
            name = raw_name.decode("utf-16le", errors="ignore")
            self.entries.append({
                "name": name, "type": etype,
                "left": left_id, "right": right_id, "child": child_id,
                "start": start_sec, "size": size,
            })

        self.minifat = []
        if self.first_minifat_sec < 0xFFFFFFFA and self.num_minifat_secs > 0:
            mf_bytes = self._read_chain(self.first_minifat_sec)
            self.minifat = list(struct.unpack_from("<%dI" % (len(mf_bytes) // 4), mf_bytes, 0))
        self.mini_stream = b""
        if self.entries and self.entries[0]["type"] == 5 and self.entries[0]["start"] < 0xFFFFFFFA:
            self.mini_stream = self._read_chain(self.entries[0]["start"], self.entries[0]["size"])

        self.streams = {}
        if self.entries:
            self._walk_dir(self.entries[0]["child"], "", set())

    def _read_sector(self, sec_id):
        off = (sec_id + 1) * self.sec_size
        return self.data[off : off + self.sec_size]

    def _read_chain(self, start, max_size=None):
        out = bytearray()
        sec = start
        seen = set()
        limit = (max_size + self.sec_size) if max_size is not None else len(self.data)
        while sec < len(self.fat) and sec < 0xFFFFFFFA and sec not in seen and len(out) < limit:
            seen.add(sec)
            out.extend(self._read_sector(sec))
            sec = self.fat[sec]
        return bytes(out[:max_size] if max_size is not None else out)

    def _read_mini_chain(self, start, size):
        out = bytearray()
        sec = start
        seen = set()
        while sec < len(self.minifat) and sec < 0xFFFFFFFA and sec not in seen and len(out) < size:
            seen.add(sec)
            off = sec * self.mini_size
            out.extend(self.mini_stream[off : off + self.mini_size])
            sec = self.minifat[sec]
        return bytes(out[:size])

    def _walk_dir(self, idx, prefix, visited):
        if idx < 0 or idx >= len(self.entries) or idx in visited:
            return
        visited.add(idx)
        e = self.entries[idx]
        self._walk_dir(e["left"], prefix, visited)
        self._walk_dir(e["right"], prefix, visited)
        path = (prefix + "/" + e["name"]) if prefix else e["name"]
        if e["type"] == 1:
            self._walk_dir(e["child"], path, visited)
        elif e["type"] == 2:
            self.streams[path] = e

    def read_stream(self, path):
        e = self.streams.get(path)
        if not e or e["size"] <= 0:
            return b""
        if e["size"] < self.mini_cutoff and self.mini_stream:
            return self._read_mini_chain(e["start"], e["size"])
        return self._read_chain(e["start"], e["size"])


def _decode_hwp_para_text(payload):
    out = []
    i = 0
    n = len(payload)
    EXT_CTRL = {1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23}
    while i + 1 < n:
        code = struct.unpack_from("<H", payload, i)[0]
        if code in EXT_CTRL:
            if code == 9:
                out.append("  ")
            i += 16
            continue
        if code in (10, 13):
            out.append("\n")
            i += 2
            continue
        if code < 32:
            i += 2
            continue
        out.append(chr(code))
        i += 2
    return _clean_text("".join(out)).strip()


def _parse_hwp5_section(raw, compressed):
    if compressed:
        try:
            buf = zlib.decompress(raw, -15)
        except Exception:
            try:
                buf = zlib.decompress(raw)
            except Exception:
                return []
    else:
        buf = raw

    paras = []
    pos = 0
    n = len(buf)
    while pos + 4 <= n:
        hdr = struct.unpack_from("<I", buf, pos)[0]
        pos += 4
        tag_id = hdr & 0x3FF
        size = (hdr >> 20) & 0xFFF
        if size == 0xFFF:
            if pos + 4 > n:
                break
            size = struct.unpack_from("<I", buf, pos)[0]
            pos += 4
        if pos + size > n:
            break
        payload = buf[pos : pos + size]
        pos += size
        if tag_id == 67:
            txt = _decode_hwp_para_text(payload)
            if txt:
                paras.append(txt)
    return paras


def _parse_hwp(fname, data):
    if data[:2] == b"PK":
        return _parse_hwpx(fname, data)

    ole = _Ole2Reader(data)
    fh = ole.read_stream("FileHeader")
    compressed = True
    if len(fh) >= 40:
        flags = struct.unpack_from("<I", fh, 36)[0]
        if flags & 0x02:
            raise ValueError("암호로 잠긴 HWP 파일은 열 수 없어요. 암호를 풀거나 PDF로 저장해 올려 주세요.")
        compressed = bool(flags & 0x01)

    sec_paths = sorted(
        [p for p in ole.streams if re.match(r"^BodyText/Section\d+$", p, re.I)],
        key=_natural_key,
    )
    blocks = []
    for sp in sec_paths:
        raw = ole.read_stream(sp)
        for line in _parse_hwp5_section(raw, compressed):
            for sub in line.splitlines():
                sub = sub.strip()
                if not sub:
                    continue
                is_h = (len(sub) <= 46 and not sub.endswith((".", "다.", "요.", "까?"))) or bool(re.match(r"^(Q\d+\.|[0-9]{1,2}\.|[IVX]+\.)", sub))
                blocks.append({"t": "h" if is_h else "p", "text": sub})

    if not blocks and "PrvText" in ole.streams:
        prv = ole.read_stream("PrvText").decode("utf-16le", errors="ignore")
        for line in prv.splitlines():
            line = _clean_text(line).strip()
            if line:
                blocks.append({"t": "p", "text": line})

    assets = {}
    for bp in sorted([p for p in ole.streams if p.startswith("BinData/")], key=_natural_key):
        raw = ole.read_stream(bp)
        if not raw:
            continue
        mime = _detect_img_mime(raw, bp)
        img_bytes = raw
        if not mime.startswith("image/") and compressed:
            try:
                dec = zlib.decompress(raw, -15)
                m2 = _detect_img_mime(dec, bp)
                if m2.startswith("image/"):
                    mime = m2
                    img_bytes = dec
            except Exception:
                pass
        if mime.startswith("image/"):
            aid = "h5img_%d" % len(assets)
            assets[aid] = (img_bytes, mime)
            blocks.append({"t": "img", "asset": aid})

    if not blocks:
        raise ValueError("HWP 파일에서 본문을 읽지 못했어요. PDF나 HWPX로 저장해 다시 올려 보세요.")

    title = os.path.splitext(os.path.basename(fname))[0][:120] or "HWP 문서"
    slides = _paginate_doc_blocks(title, blocks)
    return {
        "mode": "doc",
        "format": "HWP",
        "title": title,
        "total": len(slides),
        "w": 1280,
        "h": 720,
        "slides": slides,
        "assets": assets,
    }


def parse_presentation(file_list):
    if not file_list:
        raise ValueError("업로드할 파일을 골라 주세요")
    total_bytes = sum(len(b) for _, b in file_list)
    if total_bytes <= 0:
        raise ValueError("빈 파일은 열 수 없어요")
    if total_bytes > MAX_TOTAL_BYTES:
        raise ValueError("파일 용량은 한 번에 최대 35 MB까지 지원해요")

    if all(_ext_of(n) in ALLOWED_IMG_EXT for n, _ in file_list):
        deck = _parse_images(file_list)
    else:
        fname, data = file_list[0]
        ext = _ext_of(fname)
        if ext == ".pdf":
            deck = _parse_pdf(fname, data)
        elif ext == ".pptx":
            deck = _parse_pptx(fname, data)
        elif ext == ".hwpx":
            deck = _parse_hwpx(fname, data)
        elif ext == ".hwp":
            deck = _parse_hwp(fname, data)
        elif ext in ALLOWED_IMG_EXT:
            deck = _parse_images([(fname, data)])
        else:
            raise ValueError("지원하지 않는 파일 형식이에요 (PPTX · PDF · HWP · HWPX · JPG · PNG 지원)")

    deck["deck_id"] = secrets.token_hex(6)
    return deck
