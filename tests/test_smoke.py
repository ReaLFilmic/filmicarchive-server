"""Automated smoke & integrity test suite for FILM ARCHIVE (v304).

Run with:
    python3 -m unittest discover -s tests -v
or:
    pytest -v
"""
import importlib.util
import json
import os
import py_compile
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

HAS_FLASK = importlib.util.find_spec("flask") is not None and importlib.util.find_spec("psycopg") is not None


class TestPythonSyntaxAllModules(unittest.TestCase):
    def test_all_backend_py_files_compile(self):
        for fn in ("app.py", "db.py", "watch.py", "social.py", "lists.py", "talk.py", "cinema.py", "critics.py", "mood.py"):
            fp = os.path.join(ROOT, fn)
            self.assertTrue(os.path.isfile(fp), f"Missing {fn}")
            py_compile.compile(fp, doraise=True)


@unittest.skipUnless(HAS_FLASK, "flask/psycopg not installed in bare stdlib environment")
class TestWatchConfigSanitization(unittest.TestCase):
    def test_sanitize_custom_config_defaults_and_blocks(self):
        import watch
        cfg = watch._sanitize_custom_config({
            "shell": "blank",
            "sky": "frutiger",
            "brightness": 1.45,
            "accent": "#38BDF8",
            "props": ["bubbles", "invalid_prop"],
            "blocks": [
                ["block", 1.0, 10.7, -2.0, 1, "st_mrb_wht"],
                ["invalid_part", 0, 10, 0, 0, "st_mrb_wht"],
                ["wall", 999.0, 2.0, -999.0, 7, "wd_wal_nat!@#"],
            ],
        })
        self.assertEqual(cfg["shell"], "blank")
        self.assertEqual(cfg["sky"], "frutiger")
        self.assertEqual(cfg["brightness"], 1.45)
        self.assertEqual(cfg["accent"], "#38bdf8")
        self.assertEqual(cfg["props"], ["bubbles"])
        self.assertEqual(len(cfg["blocks"]), 2)
        self.assertEqual(cfg["blocks"][0], ["block", 1.0, 10.7, -2.0, 1, "st_mrb_wht"])
        self.assertEqual(cfg["blocks"][1][1], 40.0)
        self.assertEqual(cfg["blocks"][1][2], 8.0)
        self.assertEqual(cfg["blocks"][1][5], "wd_wal_nat")

    def test_sanitize_hex_rejects_bad_color(self):
        import watch
        self.assertEqual(watch._sanitize_hex("javascript:alert(1)", "#112233"), "#112233")
        self.assertEqual(watch._sanitize_hex("#ABCDEF", "#112233"), "#abcdef")


@unittest.skipUnless(HAS_FLASK, "flask/psycopg not installed in bare stdlib environment")
class TestSocialCompatibility(unittest.TestCase):
    def test_compute_compatibility_score(self):
        import social
        me = {101: 4.5, 102: 4.0, 103: 5.0, 104: 3.5}
        them = {101: 4.5, 102: 4.0, 103: 4.5, 104: 3.5}
        res = social.compute_compatibility(me, them)
        self.assertEqual(res["common_count"], 4)
        self.assertIsNotNone(res["match_pct"])
        self.assertGreaterEqual(res["match_pct"], 85)


class TestArchitectCatalogIntegrity(unittest.TestCase):
    def test_all_220_materials_and_textures_exist(self):
        arch_path = os.path.join(ROOT, "static", "watchroom", "architect.js")
        tex_root = os.path.join(ROOT, "static", "watchroom", "textures")
        src = open(arch_path, "r", encoding="utf-8").read()
        m = re.search(r"export const ARCHITECT_MATERIALS = (\[[\s\S]*?\]);", src)
        self.assertIsNotNone(m, "ARCHITECT_MATERIALS array not found")
        mats = json.loads(m.group(1))
        self.assertEqual(len(mats), 220)
        seen = set()
        for item in mats:
            mid = item["id"]
            self.assertNotIn(mid, seen, f"Duplicate material id: {mid}")
            seen.add(mid)
            for tk in ("alb", "nrm", "rgh", "ao", "emi"):
                rel = item.get(tk)
                if rel:
                    fp = os.path.join(tex_root, rel)
                    self.assertTrue(os.path.isfile(fp), f"Missing texture {rel} for {mid}")

    def test_instanced_batching_and_live_env_present(self):
        arch_src = open(os.path.join(ROOT, "static", "watchroom", "architect.js"), "r", encoding="utf-8").read()
        self.assertIn("setBatchedView(", arch_src)
        self.assertIn("THREE.InstancedMesh", arch_src)
        th_src = open(os.path.join(ROOT, "static", "watchroom", "theater.js"), "r", encoding="utf-8").read()
        self.assertIn("setCustomEnv(", th_src)


class TestFollowFeedAndModularIntegrity(unittest.TestCase):
    def test_social_feed_route_and_board_nickname_link(self):
        soc_src = open(os.path.join(ROOT, "social.py"), "r", encoding="utf-8").read()
        self.assertIn('"/api/social/feed"', soc_src)
        brd_src = open(os.path.join(ROOT, "static", "tabs", "board.html"), "r", encoding="utf-8").read()
        self.assertIn("proto-social-user", brd_src)
        aj_src = open(os.path.join(ROOT, "static", "app.js"), "r", encoding="utf-8").read()
        self.assertIn('d.tag === "proto-social-user"', aj_src)
        self.assertIn("/api/social/feed", aj_src)

    def test_no_zero_byte_assets_and_modular_imports(self):
        static_dir = os.path.join(ROOT, "static")
        for dp, _, fns in os.walk(static_dir):
            for fn in fns:
                fp = os.path.join(dp, fn)
                self.assertGreater(os.path.getsize(fp), 0, f"Zero-byte static file: {fp}")
        th_src = open(os.path.join(static_dir, "watchroom", "theater.js"), "r", encoding="utf-8").read()
        self.assertIn("/watchroom/theater_themes.js", th_src)
        self.assertIn("SEAT_MATERIAL_PROFILES", th_src)
        tt_src = open(os.path.join(static_dir, "watchroom", "theater_themes.js"), "r", encoding="utf-8").read()
        self.assertIn("export const SEAT_MATERIAL_PROFILES", tt_src)
        self.assertTrue(os.path.isfile(os.path.join(static_dir, "watchroom", "theater_themes.js")))
        self.assertTrue(os.path.isfile(os.path.join(static_dir, "diorama25d.js")))
        for _tab in ("atlas.html", "alchemy.html", "lens.html"):
            self.assertTrue(os.path.isfile(os.path.join(static_dir, "tabs", _tab)))

    def test_version_queries_consistent(self):
        idx = open(os.path.join(ROOT, "static", "index.html"), "r", encoding="utf-8").read()
        aj = open(os.path.join(ROOT, "static", "app.js"), "r", encoding="utf-8").read()
        m_ver = re.search(r'var TAB_VER = "(\d+)";', aj)
        self.assertIsNotNone(m_ver)
        ver = m_ver.group(1)
        self.assertIn(f"/app.js?v={ver}", idx)
        self.assertIn(f"/app.css?v={ver}", idx)


if __name__ == "__main__":
    unittest.main()
