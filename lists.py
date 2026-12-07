# lists.py — 공개 프로필 · 3D 진열장 공유 링크(/u/<handle>) & 유저 커스텀 리스트(/list/<id>, /api/lists)

import concurrent.futures
import html
import json
import os
import threading
from urllib.parse import quote

import requests

from flask import Blueprint, Response, current_app, jsonify, request, session

import db
import social as _social

bp = Blueprint("lists", __name__)

_TABLES_READY = False
_TABLES_LOCK = threading.Lock()


def _conn():
    fn = getattr(db, "pooled_connect", None)
    return fn() if callable(fn) else db.connect()


def _ensure_tables():
    global _TABLES_READY
    if _TABLES_READY:
        return
    with _TABLES_LOCK:
        if _TABLES_READY:
            return
        with _conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS user_lists (
                      id          SERIAL PRIMARY KEY,
                      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                      title       TEXT NOT NULL,
                      description TEXT NOT NULL DEFAULT '',
                      is_public   BOOLEAN NOT NULL DEFAULT true,
                      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
                      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
                    );
                    CREATE TABLE IF NOT EXISTS user_list_items (
                      list_id     INTEGER NOT NULL REFERENCES user_lists(id) ON DELETE CASCADE,
                      tmdb_id     INTEGER NOT NULL,
                      title       TEXT NOT NULL DEFAULT '',
                      year        TEXT NOT NULL DEFAULT '',
                      poster_path TEXT NOT NULL DEFAULT '',
                      note        TEXT NOT NULL DEFAULT '',
                      position    INTEGER NOT NULL DEFAULT 0,
                      added_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
                      PRIMARY KEY (list_id, tmdb_id)
                    );
                    CREATE TABLE IF NOT EXISTS user_list_likes (
                      list_id     INTEGER NOT NULL REFERENCES user_lists(id) ON DELETE CASCADE,
                      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
                      PRIMARY KEY (list_id, user_id)
                    );
                    CREATE INDEX IF NOT EXISTS idx_user_lists_user ON user_lists (user_id, updated_at DESC);
                    CREATE INDEX IF NOT EXISTS idx_user_lists_public ON user_lists (updated_at DESC) WHERE is_public = true;
                    CREATE INDEX IF NOT EXISTS idx_user_list_items_list ON user_list_items (list_id, position ASC, added_at ASC);
                    """
                )
            conn.commit()
        _TABLES_READY = True


def _resolve_user_by_handle(cur, handle):
    h = (handle or "").strip()
    if not h or len(h) > 40:
        return None
    cur.execute(
        "SELECT id, nickname FROM users WHERE nickname IS NOT NULL AND lower(trim(nickname)) = lower(%s) LIMIT 1",
        (h,),
    )
    row = cur.fetchone()
    if row:
        return int(row[0]), str(row[1]).strip()
    if h.isdigit():
        cur.execute("SELECT id, nickname, name FROM users WHERE id = %s", (int(h),))
        r2 = cur.fetchone()
        if r2:
            disp = (str(r2[1] or "").strip() or str(r2[2] or "").strip() or f"시네필 #{r2[0]}")
            return int(r2[0]), disp
    return None


def _hydrate_tmdb_meta_from_db(cur, tmdb_ids):
    """curated_resolve_cache / collection_posters 에서 이미 캐시된 제목·연도·포스터 경로를 일괄 조회 (~10ms)."""
    ids = sorted({int(t) for t in tmdb_ids if t and int(t) > 0})
    out = {}
    if not ids:
        return out
    try:
        cur.execute(
            """
            SELECT (payload->>'id')::int AS tid,
                   COALESCE(payload->>'title', '') AS title,
                   LEFT(COALESCE(payload->>'release_date', ''), 4) AS yr,
                   COALESCE(payload->>'poster_path', '') AS pp
            FROM curated_resolve_cache
            WHERE (payload->>'id') ~ '^[0-9]+$'
              AND (payload->>'id')::int = ANY(%s)
            """,
            (ids,),
        )
        for tid, title, yr, pp in cur.fetchall():
            if tid and tid not in out and (title or pp):
                out[int(tid)] = {
                    "title": str(title or "").strip(),
                    "year": str(yr or "").strip(),
                    "poster_path": str(pp or "").strip(),
                }
    except Exception:
        pass
    missing = [t for t in ids if t not in out]
    if missing:
        try:
            cur.execute(
                "SELECT tmdb_id, poster_path, year FROM collection_posters WHERE tmdb_id = ANY(%s)",
                (missing,),
            )
            for tid, pp, yr in cur.fetchall():
                if tid and int(tid) not in out and pp:
                    out[int(tid)] = {
                        "title": "",
                        "year": str(yr or ""),
                        "poster_path": str(pp or "").strip(),
                    }
        except Exception:
            pass

    # 3) DB에 아직 제목이 없는 작품(예: 118, 1730 등)은 서버에서 TMDB ko-KR 병렬 조회 후 DB 영구 캐시!
    need_title = [t for t in ids if not (out.get(t) or {}).get("title")][:24]
    if need_title:
        tmdb_key = (os.environ.get("TMDB_API_KEY") or "03d13268fd8493feaf306767a3791f7a").strip()
        if tmdb_key:
            def _fetch_one(tid):
                headers = {"User-Agent": "FILM-ARCHIVE/1.0", "Accept": "application/json"}
                params = {"language": "ko-KR"}
                if len(tmdb_key) > 80 or tmdb_key.startswith("eyJ"):
                    headers["Authorization"] = "Bearer " + tmdb_key
                else:
                    params["api_key"] = tmdb_key
                try:
                    r = requests.get(f"https://api.themoviedb.org/3/movie/{tid}", params=params, headers=headers, timeout=2.5)
                    if r.ok:
                        d = r.json() or {}
                        ti = str(d.get("title") or d.get("original_title") or "").strip()
                        yr = str(d.get("release_date") or "")[:4]
                        pp = str(d.get("poster_path") or "").strip()
                        if ti:
                            return tid, {"id": tid, "title": ti, "release_date": str(d.get("release_date") or ""), "poster_path": pp, "year": yr}
                except Exception:
                    pass
                return tid, None

            fetched = []
            try:
                with concurrent.futures.ThreadPoolExecutor(max_workers=min(6, len(need_title))) as pool:
                    for tid, info in pool.map(_fetch_one, need_title, timeout=3.5):
                        if info:
                            out[tid] = {
                                "title": info["title"],
                                "year": info["year"],
                                "poster_path": info["poster_path"] or (out.get(tid) or {}).get("poster_path", ""),
                            }
                            fetched.append((tid, info))
            except Exception:
                pass
            if fetched:
                def _persist_meta(rows_to_save):
                    try:
                        with _conn() as c2:
                            with c2.cursor() as cur2:
                                for tid_s, inf_s in rows_to_save:
                                    cur2.execute(
                                        "INSERT INTO curated_resolve_cache (cache_key, payload, updated_at) "
                                        "VALUES (%s, %s::jsonb, now()) "
                                        "ON CONFLICT (cache_key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()",
                                        (f"__meta__:{tid_s}", json.dumps(inf_s, ensure_ascii=False)),
                                    )
                            c2.commit()
                    except Exception:
                        pass
                threading.Thread(target=_persist_meta, args=(fetched,), daemon=True).start()
    return out


def _render_profile_shell(og_title, og_desc, og_url, boot_json):
    """static/profile.html 에 동적 OpenGraph 메타 태그와 초기 부트 정보를 주입해 반환합니다."""
    sdir = current_app.static_folder or "static"
    fp = os.path.join(sdir, "profile.html")
    with open(fp, "r", encoding="utf-8") as fh:
        doc = fh.read()
    esc_t = html.escape(og_title, quote=True)
    esc_d = html.escape(og_desc, quote=True)
    esc_u = html.escape(og_url, quote=True)
    safe_boot = json.dumps(boot_json, ensure_ascii=False).replace("</", "<\\/")
    doc = (
        doc.replace("__OG_TITLE__", esc_t)
        .replace("__OG_DESC__", esc_d)
        .replace("__OG_URL__", esc_u)
        .replace("__BOOT_JSON__", safe_boot)
    )
    resp = Response(doc, status=200, mimetype="text/html; charset=utf-8")
    resp.headers["Cache-Control"] = "no-cache"
    return resp


@bp.route("/u/<path:handle>", methods=["GET"])
def public_profile_page(handle):
    _ensure_tables()
    _social._ensure_table()
    clean_h = handle.strip().strip("/")
    base = (request.url_root or "https://filmicarchive-server.onrender.com/").rstrip("/")
    page_url = f"{base}/u/{quote(clean_h, safe='')}"

    og_title = f"{clean_h}의 3D 진열장 · FILM ARCHIVE"
    og_desc = "3D 블루레이 진열장, 별점 기록, 커스텀 영화 리스트를 구경해 보세요."
    found_handle = clean_h
    try:
        with _conn() as conn:
            with conn.cursor() as cur:
                u = _resolve_user_by_handle(cur, clean_h)
                if u:
                    uid, nick = u
                    found_handle = nick
                    cur.execute(
                        "SELECT COUNT(*)::int, COALESCE(AVG(score), 0) FROM records WHERE user_id = %s AND score IS NOT NULL AND score > 0",
                        (uid,),
                    )
                    rc, avg_s = cur.fetchone() or (0, 0)
                    cur.execute(
                        "SELECT COUNT(*)::int FROM user_lists WHERE user_id = %s AND is_public = true",
                        (uid,),
                    )
                    lc = int((cur.fetchone() or [0])[0] or 0)
                    og_title = f"{nick}의 3D 진열장 · FILM ARCHIVE"
                    bits = [f"평가 {int(rc or 0)}편"]
                    if rc:
                        bits.append(f"평균 ★{float(avg_s):.1f}")
                    if lc:
                        bits.append(f"커스텀 리스트 {lc}개")
                    og_desc = " · ".join(bits) + " — 3D 블루레이 진열장과 영화 취향을 확인해 보세요."
    except Exception:
        pass

    return _render_profile_shell(
        og_title,
        og_desc,
        page_url,
        {"mode": "profile", "handle": found_handle},
    )


@bp.route("/list/<int:list_id>", methods=["GET"])
def public_list_page(list_id):
    _ensure_tables()
    base = (request.url_root or "https://filmicarchive-server.onrender.com/").rstrip("/")
    page_url = f"{base}/list/{list_id}"
    og_title = "유저 커스텀 리스트 · FILM ARCHIVE"
    og_desc = "시네필이 직접 엄선한 영화 리스트를 확인해 보세요."
    try:
        with _conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT l.title, l.description, l.is_public, COALESCE(u.nickname, u.name, '시네필'),
                           (SELECT COUNT(*)::int FROM user_list_items i WHERE i.list_id = l.id)
                    FROM user_lists l
                    JOIN users u ON u.id = l.user_id
                    WHERE l.id = %s
                    """,
                    (list_id,),
                )
                row = cur.fetchone()
                if row and row[2]:
                    l_title, l_desc, _, author, cnt = row
                    og_title = f"{l_title} · by {author} — FILM ARCHIVE"
                    og_desc = (f"영화 {int(cnt or 0)}편 · " + (str(l_desc or "").strip()[:120] or "직접 큐레이션한 영화 리스트"))
    except Exception:
        pass

    return _render_profile_shell(
        og_title,
        og_desc,
        page_url,
        {"mode": "list", "listId": int(list_id)},
    )


@bp.route("/api/u/<path:handle>", methods=["GET"])
def api_public_profile(handle):
    """공개 프로필 + 3D 진열장 아이템(최대 48편) + 별점 분포 + 최근 코멘트 + 공개 리스트 + 취향 궁합."""
    _ensure_tables()
    _social._ensure_table()
    clean_h = handle.strip().strip("/")
    me = session.get("user_id")

    with _conn() as conn:
        with conn.cursor() as cur:
            resolved = _resolve_user_by_handle(cur, clean_h)
            if not resolved:
                return jsonify({"ok": False, "error": "존재하지 않는 프로필입니다"}), 404
            target_uid, nickname = resolved

            cur.execute("SELECT COUNT(*)::int FROM user_follows WHERE following_id = %s", (target_uid,))
            follower_cnt = int((cur.fetchone() or [0])[0] or 0)
            cur.execute("SELECT COUNT(*)::int FROM user_follows WHERE follower_id = %s", (target_uid,))
            following_cnt = int((cur.fetchone() or [0])[0] or 0)

            is_following = False
            is_followed_by = False
            if me and int(me) != target_uid:
                cur.execute(
                    "SELECT 1 FROM user_follows WHERE follower_id = %s AND following_id = %s",
                    (me, target_uid),
                )
                is_following = cur.fetchone() is not None
                cur.execute(
                    "SELECT 1 FROM user_follows WHERE follower_id = %s AND following_id = %s",
                    (target_uid, me),
                )
                is_followed_by = cur.fetchone() is not None

            cur.execute(
                """
                SELECT tmdb_id, score, comment, spoiler, watched_at, updated_at
                FROM records
                WHERE user_id = %s
                ORDER BY COALESCE(score, 0) DESC, updated_at DESC
                """,
                (target_uid,),
            )
            rec_rows = cur.fetchall()

            me_map = {}
            if me and int(me) != target_uid:
                cur.execute(
                    "SELECT tmdb_id, score FROM records WHERE user_id = %s AND score IS NOT NULL AND score > 0",
                    (me,),
                )
                me_map = {int(r[0]): float(r[1]) for r in cur.fetchall()}

            is_me = bool(me and int(me) == target_uid)
            if is_me:
                cur.execute(
                    """
                    SELECT l.id, l.title, l.description, l.is_public, l.updated_at,
                           (SELECT COUNT(*)::int FROM user_list_items i WHERE i.list_id = l.id) AS item_cnt,
                           (SELECT COUNT(*)::int FROM user_list_likes k WHERE k.list_id = l.id) AS like_cnt
                    FROM user_lists l
                    WHERE l.user_id = %s
                    ORDER BY l.updated_at DESC
                    LIMIT 30
                    """,
                    (target_uid,),
                )
            else:
                cur.execute(
                    """
                    SELECT l.id, l.title, l.description, l.is_public, l.updated_at,
                           (SELECT COUNT(*)::int FROM user_list_items i WHERE i.list_id = l.id) AS item_cnt,
                           (SELECT COUNT(*)::int FROM user_list_likes k WHERE k.list_id = l.id) AS like_cnt
                    FROM user_lists l
                    WHERE l.user_id = %s AND l.is_public = true
                    ORDER BY l.updated_at DESC
                    LIMIT 30
                    """,
                    (target_uid,),
                )
            list_rows = cur.fetchall()
            list_ids = [int(r[0]) for r in list_rows]
            previews_by_list = {lid: [] for lid in list_ids}
            if list_ids:
                cur.execute(
                    """
                    SELECT list_id, tmdb_id, poster_path
                    FROM (
                      SELECT list_id, tmdb_id, poster_path,
                             ROW_NUMBER() OVER (PARTITION BY list_id ORDER BY position ASC, added_at ASC) AS rn
                      FROM user_list_items
                      WHERE list_id = ANY(%s)
                    ) sub
                    WHERE rn <= 4
                    ORDER BY list_id, rn
                    """,
                    (list_ids,),
                )
                for lid, tid, pp in cur.fetchall():
                    previews_by_list[int(lid)].append({"tmdb_id": int(tid), "poster_path": str(pp or "").strip()})

            rev_tids = [int(r[0]) for r in rec_rows if str(r[2] or "").strip()][:24]
            top_tids = list(dict.fromkeys([int(r[0]) for r in rec_rows[:48]] + rev_tids))
            meta_map = _hydrate_tmdb_meta_from_db(cur, top_tids)

    their_map = {}
    their_meta = {}
    hist = {str(x / 2.0): 0 for x in range(1, 11)}
    five_cnt = 0
    comment_cnt = 0
    shelf_items = []
    reviews = []

    for idx, r in enumerate(rec_rows):
        tid = int(r[0])
        sc = float(r[1]) if r[1] is not None else 0.0
        cmt = str(r[2] or "").strip()
        sp = bool(r[3])
        wat = r[4].isoformat() if r[4] else ""
        uat = r[5].isoformat() if r[5] else ""
        mm = meta_map.get(tid) or {}

        if sc > 0:
            their_map[tid] = sc
            their_meta[tid] = {"comment": cmt, "spoiler": sp, "watched_at": wat, "updated_at": uat}
            bk = str(round(min(5.0, max(0.5, round(sc * 2) / 2.0)), 1))
            if bk in hist:
                hist[bk] += 1
            if sc >= 4.95:
                five_cnt += 1
        if cmt:
            comment_cnt += 1
            if len(reviews) < 20:
                reviews.append({
                    "tmdb_id": tid,
                    "score": sc,
                    "comment": cmt,
                    "spoiler": sp,
                    "watched_at": wat,
                    "updated_at": uat,
                    "title": mm.get("title") or "",
                    "year": mm.get("year") or "",
                    "poster_path": mm.get("poster_path") or "",
                })
        if idx < 48:
            shelf_items.append({
                "tmdb_id": tid,
                "score": sc,
                "comment": cmt,
                "spoiler": sp,
                "watched_at": wat,
                "title": mm.get("title") or "",
                "year": mm.get("year") or "",
                "poster_path": mm.get("poster_path") or "",
            })

    reviews.sort(key=lambda x: x["updated_at"], reverse=True)

    rated_cnt = len(their_map)
    avg_sc = round(sum(their_map.values()) / rated_cnt, 2) if rated_cnt else 0.0
    compat = _social.compute_compatibility(me_map, their_map, their_meta) if (me and not is_me) else None

    public_lists = []
    for r in list_rows:
        lid = int(r[0])
        public_lists.append({
            "id": lid,
            "title": str(r[1]),
            "description": str(r[2] or ""),
            "is_public": bool(r[3]),
            "updated_at": r[4].isoformat() if r[4] else "",
            "item_count": int(r[5] or 0),
            "like_count": int(r[6] or 0),
            "previews": previews_by_list.get(lid) or [],
        })

    base = (request.url_root or "").rstrip("/")
    return jsonify({
        "ok": True,
        "user": {
            "user_id": target_uid,
            "nickname": nickname,
            "total_records": len(rec_rows),
            "rated_count": rated_cnt,
            "avg_score": avg_sc,
            "five_count": five_cnt,
            "comment_count": comment_cnt,
            "follower_count": follower_cnt,
            "following_count": following_cnt,
            "list_count": len(public_lists),
            "is_following": is_following,
            "is_followed_by": is_followed_by,
            "is_me": is_me,
            "share_path": f"/u/{quote(nickname, safe='')}",
            "share_url": f"{base}/u/{quote(nickname, safe='')}" if base else f"/u/{quote(nickname, safe='')}",
        },
        "logged_in": bool(me),
        "compatibility": compat,
        "rating_hist": hist,
        "shelf_items": shelf_items,
        "reviews": reviews,
        "lists": public_lists,
    })


@bp.route("/api/lists", methods=["GET"])
def api_lists_index():
    """커스텀 리스트 탐색(public) / 내 리스트(mine) / 좋아요한 리스트(liked)."""
    _ensure_tables()
    me = session.get("user_id")
    tab = (request.args.get("tab") or "public").strip().lower()
    q = (request.args.get("q") or "").strip()[:60]
    sort = (request.args.get("sort") or "recent").strip().lower()
    try:
        check_tmdb = int(request.args.get("tmdb_id") or 0)
    except Exception:
        check_tmdb = 0

    if tab in ("mine", "liked") and not me:
        return jsonify({"ok": True, "logged_in": False, "items": []})

    with _conn() as conn:
        with conn.cursor() as cur:
            where_parts = []
            params = []
            if tab == "mine":
                where_parts.append("l.user_id = %s")
                params.append(int(me))
            elif tab == "liked":
                where_parts.append("EXISTS (SELECT 1 FROM user_list_likes lk WHERE lk.list_id = l.id AND lk.user_id = %s)")
                params.append(int(me))
                where_parts.append("(l.is_public = true OR l.user_id = %s)")
                params.append(int(me))
            else:
                where_parts.append("l.is_public = true")

            if q:
                like_q = f"%{q}%"
                where_parts.append("(l.title ILIKE %s OR l.description ILIKE %s OR COALESCE(u.nickname, u.name, '') ILIKE %s)")
                params.extend([like_q, like_q, like_q])

            order_sql = "like_cnt DESC, l.updated_at DESC" if sort == "popular" else "l.updated_at DESC"
            sql = f"""
                SELECT l.id, l.user_id, COALESCE(NULLIF(trim(u.nickname), ''), NULLIF(trim(u.name), ''), '시네필') AS author,
                       l.title, l.description, l.is_public, l.created_at, l.updated_at,
                       (SELECT COUNT(*)::int FROM user_list_items i WHERE i.list_id = l.id) AS item_cnt,
                       (SELECT COUNT(*)::int FROM user_list_likes k WHERE k.list_id = l.id) AS like_cnt
                FROM user_lists l
                JOIN users u ON u.id = l.user_id
                WHERE {' AND '.join(where_parts)}
                ORDER BY {order_sql}
                LIMIT 60
            """
            cur.execute(sql, tuple(params))
            rows = cur.fetchall()

            lids = [int(r[0]) for r in rows]
            previews = {lid: [] for lid in lids}
            liked_set = set()
            contains_set = set()

            if lids:
                cur.execute(
                    """
                    SELECT list_id, tmdb_id, poster_path
                    FROM (
                      SELECT list_id, tmdb_id, poster_path,
                             ROW_NUMBER() OVER (PARTITION BY list_id ORDER BY position ASC, added_at ASC) AS rn
                      FROM user_list_items
                      WHERE list_id = ANY(%s)
                    ) sub
                    WHERE rn <= 4
                    ORDER BY list_id, rn
                    """,
                    (lids,),
                )
                for lid, tid, pp in cur.fetchall():
                    previews[int(lid)].append({"tmdb_id": int(tid), "poster_path": str(pp or "").strip()})

                if me:
                    cur.execute(
                        "SELECT list_id FROM user_list_likes WHERE user_id = %s AND list_id = ANY(%s)",
                        (int(me), lids),
                    )
                    liked_set = {int(r[0]) for r in cur.fetchall()}

                if check_tmdb > 0:
                    cur.execute(
                        "SELECT list_id FROM user_list_items WHERE tmdb_id = %s AND list_id = ANY(%s)",
                        (check_tmdb, lids),
                    )
                    contains_set = {int(r[0]) for r in cur.fetchall()}

    items = []
    for r in rows:
        lid = int(r[0])
        uid_row = int(r[1])
        items.append({
            "id": lid,
            "author_id": uid_row,
            "author": str(r[2]),
            "title": str(r[3]),
            "description": str(r[4] or ""),
            "is_public": bool(r[5]),
            "created_at": r[6].isoformat() if r[6] else "",
            "updated_at": r[7].isoformat() if r[7] else "",
            "item_count": int(r[8] or 0),
            "like_count": int(r[9] or 0),
            "liked": lid in liked_set,
            "is_owner": bool(me and int(me) == uid_row),
            "contains_tmdb": lid in contains_set,
            "previews": previews.get(lid) or [],
        })

    return jsonify({"ok": True, "logged_in": bool(me), "items": items})


@bp.route("/api/lists", methods=["POST"])
def api_lists_create():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"ok": False, "error": "로그인이 필요합니다"}), 401
    _ensure_tables()
    body = request.get_json(silent=True) or {}
    title = str(body.get("title") or "").strip()
    desc = str(body.get("description") or "").strip()[:400]
    is_public = bool(body.get("is_public", True))
    if len(title) < 2 or len(title) > 60:
        return jsonify({"ok": False, "error": "리스트 제목은 2~60자로 입력해 주세요"}), 400

    init_film = body.get("initial_film")
    with _conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*)::int FROM user_lists WHERE user_id = %s", (int(uid),))
            cnt = int((cur.fetchone() or [0])[0] or 0)
            if cnt >= 50:
                return jsonify({"ok": False, "error": "리스트는 계정당 최대 50개까지 만들 수 있습니다"}), 400
            cur.execute(
                "INSERT INTO user_lists (user_id, title, description, is_public) VALUES (%s, %s, %s, %s) RETURNING id",
                (int(uid), title, desc, is_public),
            )
            lid = int(cur.fetchone()[0])
            if isinstance(init_film, dict) and int(init_film.get("tmdb_id") or 0) > 0:
                cur.execute(
                    """
                    INSERT INTO user_list_items (list_id, tmdb_id, title, year, poster_path, note, position)
                    VALUES (%s, %s, %s, %s, %s, %s, 0)
                    ON CONFLICT (list_id, tmdb_id) DO NOTHING
                    """,
                    (
                        lid,
                        int(init_film["tmdb_id"]),
                        str(init_film.get("title") or "").strip()[:120],
                        str(init_film.get("year") or "").strip()[:10],
                        str(init_film.get("poster_path") or "").strip()[:180],
                        str(init_film.get("note") or "").strip()[:200],
                    ),
                )
        conn.commit()
    return jsonify({"ok": True, "id": lid, "title": title, "is_public": is_public}), 201


@bp.route("/api/lists/<int:list_id>", methods=["GET"])
def api_lists_detail(list_id):
    _ensure_tables()
    me = session.get("user_id")
    with _conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT l.id, l.user_id, COALESCE(NULLIF(trim(u.nickname), ''), NULLIF(trim(u.name), ''), '시네필') AS author,
                       l.title, l.description, l.is_public, l.created_at, l.updated_at,
                       (SELECT COUNT(*)::int FROM user_list_likes k WHERE k.list_id = l.id) AS like_cnt
                FROM user_lists l
                JOIN users u ON u.id = l.user_id
                WHERE l.id = %s
                """,
                (list_id,),
            )
            row = cur.fetchone()
            if not row:
                return jsonify({"ok": False, "error": "리스트를 찾을 수 없습니다"}), 404
            owner_id = int(row[1])
            is_owner = bool(me and int(me) == owner_id)
            if not row[5] and not is_owner:
                return jsonify({"ok": False, "error": "비공개 리스트입니다"}), 403

            liked = False
            if me:
                cur.execute(
                    "SELECT 1 FROM user_list_likes WHERE list_id = %s AND user_id = %s",
                    (list_id, int(me)),
                )
                liked = cur.fetchone() is not None

            cur.execute(
                """
                SELECT tmdb_id, title, year, poster_path, note, position, added_at
                FROM user_list_items
                WHERE list_id = %s
                ORDER BY position ASC, added_at ASC
                """,
                (list_id,),
            )
            irows = cur.fetchall()

    items = [
        {
            "tmdb_id": int(r[0]),
            "title": str(r[1] or ""),
            "year": str(r[2] or ""),
            "poster_path": str(r[3] or ""),
            "note": str(r[4] or ""),
            "position": int(r[5] or 0),
            "added_at": r[6].isoformat() if r[6] else "",
        }
        for r in irows
    ]
    base = (request.url_root or "").rstrip("/")
    return jsonify({
        "ok": True,
        "logged_in": bool(me),
        "list": {
            "id": int(row[0]),
            "author_id": owner_id,
            "author": str(row[2]),
            "author_profile_path": f"/u/{quote(str(row[2]), safe='')}",
            "title": str(row[3]),
            "description": str(row[4] or ""),
            "is_public": bool(row[5]),
            "created_at": row[6].isoformat() if row[6] else "",
            "updated_at": row[7].isoformat() if row[7] else "",
            "like_count": int(row[8] or 0),
            "liked": liked,
            "is_owner": is_owner,
            "share_path": f"/list/{int(row[0])}",
            "share_url": f"{base}/list/{int(row[0])}" if base else f"/list/{int(row[0])}",
        },
        "items": items,
    })


@bp.route("/api/lists/<int:list_id>", methods=["PATCH", "DELETE"])
def api_lists_mutate(list_id):
    uid = session.get("user_id")
    if not uid:
        return jsonify({"ok": False, "error": "로그인이 필요합니다"}), 401
    _ensure_tables()
    with _conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT user_id FROM user_lists WHERE id = %s", (list_id,))
            row = cur.fetchone()
            if not row:
                return jsonify({"ok": False, "error": "리스트를 찾을 수 없습니다"}), 404
            if int(row[0]) != int(uid):
                return jsonify({"ok": False, "error": "권한이 없습니다"}), 403
            if request.method == "DELETE":
                cur.execute("DELETE FROM user_lists WHERE id = %s", (list_id,))
                conn.commit()
                return jsonify({"ok": True, "deleted": True})
            body = request.get_json(silent=True) or {}
            title = str(body.get("title") or "").strip()
            desc = str(body.get("description") or "").strip()[:400]
            is_public = bool(body.get("is_public", True))
            if len(title) < 2 or len(title) > 60:
                return jsonify({"ok": False, "error": "리스트 제목은 2~60자로 입력해 주세요"}), 400
            cur.execute(
                "UPDATE user_lists SET title = %s, description = %s, is_public = %s, updated_at = now() WHERE id = %s",
                (title, desc, is_public, list_id),
            )
        conn.commit()
    return jsonify({"ok": True, "id": list_id, "title": title, "description": desc, "is_public": is_public})


@bp.route("/api/lists/<int:list_id>/items", methods=["POST"])
def api_lists_add_item(list_id):
    uid = session.get("user_id")
    if not uid:
        return jsonify({"ok": False, "error": "로그인이 필요합니다"}), 401
    _ensure_tables()
    body = request.get_json(silent=True) or {}
    try:
        tmdb_id = int(body.get("tmdb_id") or 0)
    except Exception:
        tmdb_id = 0
    if tmdb_id <= 0:
        return jsonify({"ok": False, "error": "올바른 작품 번호가 필요합니다"}), 400
    title = str(body.get("title") or "").strip()[:120]
    year = str(body.get("year") or "").strip()[:10]
    poster_path = str(body.get("poster_path") or "").strip()[:180]
    note = str(body.get("note") or "").strip()[:200]

    with _conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT user_id FROM user_lists WHERE id = %s", (list_id,))
            row = cur.fetchone()
            if not row:
                return jsonify({"ok": False, "error": "리스트를 찾을 수 없습니다"}), 404
            if int(row[0]) != int(uid):
                return jsonify({"ok": False, "error": "권한이 없습니다"}), 403
            cur.execute("SELECT COUNT(*)::int, COALESCE(MAX(position), -1)::int FROM user_list_items WHERE list_id = %s", (list_id,))
            cnt, max_pos = cur.fetchone() or (0, -1)
            if int(cnt) >= 120:
                return jsonify({"ok": False, "error": "리스트 하나에 최대 120편까지 담을 수 있습니다"}), 400
            cur.execute(
                """
                INSERT INTO user_list_items (list_id, tmdb_id, title, year, poster_path, note, position)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (list_id, tmdb_id) DO UPDATE SET
                  title = CASE WHEN EXCLUDED.title <> '' THEN EXCLUDED.title ELSE user_list_items.title END,
                  year = CASE WHEN EXCLUDED.year <> '' THEN EXCLUDED.year ELSE user_list_items.year END,
                  poster_path = CASE WHEN EXCLUDED.poster_path <> '' THEN EXCLUDED.poster_path ELSE user_list_items.poster_path END,
                  note = EXCLUDED.note
                """,
                (list_id, tmdb_id, title, year, poster_path, note, int(max_pos) + 1),
            )
            cur.execute("UPDATE user_lists SET updated_at = now() WHERE id = %s", (list_id,))
        conn.commit()
    return jsonify({"ok": True, "list_id": list_id, "tmdb_id": tmdb_id})


@bp.route("/api/lists/<int:list_id>/items/<int:tmdb_id>", methods=["DELETE"])
def api_lists_remove_item(list_id, tmdb_id):
    uid = session.get("user_id")
    if not uid:
        return jsonify({"ok": False, "error": "로그인이 필요합니다"}), 401
    _ensure_tables()
    with _conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT user_id FROM user_lists WHERE id = %s", (list_id,))
            row = cur.fetchone()
            if not row:
                return jsonify({"ok": False, "error": "리스트를 찾을 수 없습니다"}), 404
            if int(row[0]) != int(uid):
                return jsonify({"ok": False, "error": "권한이 없습니다"}), 403
            cur.execute("DELETE FROM user_list_items WHERE list_id = %s AND tmdb_id = %s", (list_id, tmdb_id))
            cur.execute("UPDATE user_lists SET updated_at = now() WHERE id = %s", (list_id,))
        conn.commit()
    return jsonify({"ok": True, "removed": tmdb_id})


@bp.route("/api/lists/<int:list_id>/like", methods=["POST", "DELETE"])
def api_lists_like(list_id):
    uid = session.get("user_id")
    if not uid:
        return jsonify({"ok": False, "error": "로그인이 필요합니다"}), 401
    _ensure_tables()
    with _conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT is_public, user_id FROM user_lists WHERE id = %s", (list_id,))
            row = cur.fetchone()
            if not row or (not row[0] and int(row[1]) != int(uid)):
                return jsonify({"ok": False, "error": "리스트를 찾을 수 없습니다"}), 404
            if request.method == "POST":
                cur.execute(
                    "INSERT INTO user_list_likes (list_id, user_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                    (list_id, int(uid)),
                )
                liked = True
            else:
                cur.execute(
                    "DELETE FROM user_list_likes WHERE list_id = %s AND user_id = %s",
                    (list_id, int(uid)),
                )
                liked = False
            cur.execute("SELECT COUNT(*)::int FROM user_list_likes WHERE list_id = %s", (list_id,))
            like_cnt = int((cur.fetchone() or [0])[0] or 0)
        conn.commit()
    return jsonify({"ok": True, "liked": liked, "like_count": like_cnt})
