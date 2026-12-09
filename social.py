# social.py — 유저 팔로우 · 시네필 탐색 · 취향 궁합 분석 엔진

import math
import threading
from flask import Blueprint, jsonify, request, session

import db

def _db_conn():
    fn = getattr(db, "pooled_connect", None)
    return fn() if callable(fn) else db.connect()

bp = Blueprint("social", __name__)

_TABLE_READY = False
_TABLE_LOCK = threading.Lock()


def _ensure_table():
    global _TABLE_READY
    if _TABLE_READY:
        return
    with _TABLE_LOCK:
        if _TABLE_READY:
            return
        with _db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS user_follows (
                      follower_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                      following_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                      created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
                      PRIMARY KEY (follower_id, following_id),
                      CHECK (follower_id <> following_id)
                    )
                    """
                )
                cur.execute(
                    "CREATE INDEX IF NOT EXISTS idx_follows_following ON user_follows (following_id)"
                )
            conn.commit()
        _TABLE_READY = True


def _compat_tier(pct, common_n):
    if common_n <= 0 or pct is None:
        return ("아직 비교 전", "같은 영화를 1편 이상 함께 평가하면 취향 궁합이 계산됩니다.")
    if common_n == 1:
        return ("첫 접점 발견", "함께 평가한 영화가 1편입니다. 공통 작품이 쌓일수록 궁합이 정교해집니다.")
    if pct >= 88:
        return ("영혼의 시네필 단짝", "별점 결이 놀라울 정도로 비슷합니다. 상대의 고평점 미관람작을 믿고 골라도 좋습니다.")
    if pct >= 76:
        return ("결이 매우 비슷한 취향", "작품을 바라보는 시선이 상당 부분 겹칩니다. 취향 궁합이 아주 좋은 편입니다.")
    if pct >= 62:
        return ("흥미롭게 겹치는 취향", "핵심 취향은 통하면서도 가끔 신선한 시각 차이를 발견할 수 있는 조합입니다.")
    if pct >= 46:
        return ("색다른 시선의 발견", "서로 다르게 평가한 영화가 꽤 있어 새로운 관점으로 작품을 돌아보기 좋습니다.")
    return ("정반대 취향의 매력", "별점 온도 차가 뚜렷합니다. 평소 안 보던 결의 영화를 탐험할 때 참고해 보세요.")


def compute_compatibility(me_map, their_map, their_meta=None):
    """두 회원의 {tmdb_id: score} 별점 맵을 비교해 0~100% 취향 궁합과 상세 분석 데이터를 계산합니다."""
    common_ids = [tid for tid in me_map if tid in their_map]
    n = len(common_ids)

    their_picks = []
    for tid, sc in their_map.items():
        if tid in me_map or sc < 4.0:
            continue
        meta = (their_meta or {}).get(tid) or {}
        their_picks.append({
            "tmdb_id": tid,
            "their_score": sc,
            "comment": meta.get("comment") or "",
            "spoiler": bool(meta.get("spoiler")),
            "updated_at": meta.get("updated_at") or "",
        })
    their_picks.sort(key=lambda x: (-x["their_score"], x["updated_at"]), reverse=False)
    their_picks.sort(key=lambda x: (x["their_score"], x["updated_at"]), reverse=True)
    their_picks = their_picks[:12]

    if n == 0:
        tier, desc = _compat_tier(None, 0)
        return {
            "common_count": 0,
            "match_pct": None,
            "tier": tier,
            "tier_desc": desc,
            "pearson": None,
            "avg_diff": None,
            "my_avg_common": None,
            "their_avg_common": None,
            "tendency": "",
            "shared_favorites": [],
            "clashes": [],
            "their_picks_for_me": their_picks,
        }

    diffs = [abs(me_map[t] - their_map[t]) for t in common_ids]
    avg_diff = sum(diffs) / n
    my_avg_c = sum(me_map[t] for t in common_ids) / n
    th_avg_c = sum(their_map[t] for t in common_ids) / n

    # 1) 절대 별점 근접도 (차이 0 -> 100점, 차이 2.5 -> 0점)
    mae_score = max(0.0, min(100.0, (1.0 - avg_diff / 2.6) * 100.0))

    # 2) 평균 보정 피어슨 상관계수 (공통 3편 이상 & 양쪽 분산 존재 시)
    pearson = None
    if n >= 3:
        num = sum((me_map[t] - my_avg_c) * (their_map[t] - th_avg_c) for t in common_ids)
        da = sum((me_map[t] - my_avg_c) ** 2 for t in common_ids)
        db_v = sum((their_map[t] - th_avg_c) ** 2 for t in common_ids)
        if da > 1e-6 and db_v > 1e-6:
            pearson = max(-1.0, min(1.0, num / math.sqrt(da * db_v)))

    if pearson is not None:
        corr_score = (pearson + 1.0) * 50.0  # -1..1 -> 0..100
        raw_pct = mae_score * 0.56 + corr_score * 0.44
    else:
        raw_pct = mae_score

    # 공통 작품이 1~2편뿐일 때는 극단값(100% / 0%) 과신을 막기 위해 68점 방향으로 완만히 수축
    conf = n / (n + 1.6)
    final_pct = int(round(max(5.0, min(99.0, raw_pct * conf + 65.0 * (1.0 - conf)))))

    # 경향성 문구
    gap = th_avg_c - my_avg_c
    if abs(gap) < 0.18:
        tendency = "공통 작품의 평균 별점이 거의 비슷합니다."
    elif gap > 0:
        tendency = f"공통 작품에서 상대가 나보다 평균 {gap:.1f}점 더 후하게 주는 편입니다."
    else:
        tendency = f"공통 작품에서 내가 상대보다 평균 {abs(gap):.1f}점 더 후하게 주는 편입니다."

    # 함께 사랑한 인생작 (둘 다 4.0 이상)
    shared_favs = []
    for t in common_ids:
        ms, ts = me_map[t], their_map[t]
        if ms >= 4.0 and ts >= 4.0:
            shared_favs.append({
                "tmdb_id": t,
                "my_score": ms,
                "their_score": ts,
                "sum": ms + ts,
            })
    shared_favs.sort(key=lambda x: (-x["sum"], abs(x["my_score"] - x["their_score"])))
    shared_favs = [{"tmdb_id": x["tmdb_id"], "my_score": x["my_score"], "their_score": x["their_score"]} for x in shared_favs[:12]]

    # 의견이 갈린 작품 (별점 차 1.5 이상)
    clashes = []
    for t in common_ids:
        ms, ts = me_map[t], their_map[t]
        d = abs(ms - ts)
        if d >= 1.5:
            clashes.append({
                "tmdb_id": t,
                "my_score": ms,
                "their_score": ts,
                "diff": round(d, 1),
            })
    clashes.sort(key=lambda x: -x["diff"])
    clashes = clashes[:8]

    tier, desc = _compat_tier(final_pct, n)
    return {
        "common_count": n,
        "match_pct": final_pct,
        "tier": tier,
        "tier_desc": desc,
        "pearson": round(pearson, 2) if pearson is not None else None,
        "avg_diff": round(avg_diff, 2),
        "my_avg_common": round(my_avg_c, 2),
        "their_avg_common": round(th_avg_c, 2),
        "tendency": tendency,
        "shared_favorites": shared_favs,
        "clashes": clashes,
        "their_picks_for_me": their_picks,
    }


@bp.route("/api/social/discover", methods=["GET"])
def social_discover():
    """닉네임이 있는 시네필 회원 목록 + 팔로우 상태 + 나와의 빠른 취향 궁합 %를 반환합니다."""
    _ensure_table()
    me = session.get("user_id")
    q = str(request.args.get("q") or "").strip().lower()
    tab = str(request.args.get("tab") or "all").strip().lower()
    if tab not in ("all", "following", "followers"):
        tab = "all"

    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT u.id, u.nickname,
                       COUNT(r.tmdb_id) FILTER (WHERE r.score IS NOT NULL AND r.score > 0)::int AS rated_cnt,
                       COALESCE(AVG(r.score) FILTER (WHERE r.score IS NOT NULL AND r.score > 0), 0)::float AS avg_sc,
                       (SELECT COUNT(*)::int FROM user_follows f WHERE f.following_id = u.id) AS follower_cnt,
                       (SELECT COUNT(*)::int FROM user_follows f WHERE f.follower_id = u.id) AS following_cnt
                FROM users u
                LEFT JOIN records r ON r.user_id = u.id
                WHERE u.nickname IS NOT NULL AND btrim(u.nickname) <> ''
                GROUP BY u.id, u.nickname
                """
            )
            user_rows = cur.fetchall()

            following_set = set()
            follower_set = set()
            my_following_cnt = 0
            my_follower_cnt = 0
            if me:
                cur.execute("SELECT following_id FROM user_follows WHERE follower_id = %s", (me,))
                following_set = {int(r[0]) for r in cur.fetchall()}
                cur.execute("SELECT follower_id FROM user_follows WHERE following_id = %s", (me,))
                follower_set = {int(r[0]) for r in cur.fetchall()}
                my_following_cnt = len(following_set)
                my_follower_cnt = len(follower_set)

            # 로그인한 회원이 있으면 모든 회원의 별점을 한 번에 읽어 궁합 % 산출
            ratings_by_user = {}
            if me:
                cur.execute("SELECT user_id, tmdb_id, score FROM records WHERE score IS NOT NULL AND score > 0")
                for u_i, tid_i, sc_f in cur.fetchall():
                    ratings_by_user.setdefault(int(u_i), {})[int(tid_i)] = float(sc_f)

    me_map = ratings_by_user.get(int(me), {}) if me else {}

    out = []
    for row in user_rows:
        uid_i = int(row[0])
        nick = str(row[1] or "").strip()
        if me and uid_i == int(me):
            continue
        if q and q not in nick.lower():
            continue
        is_fwing = uid_i in following_set
        is_fwer = uid_i in follower_set
        if tab == "following" and not is_fwing:
            continue
        if tab == "followers" and not is_fwer:
            continue

        common_n = 0
        match_pct = None
        if me and me_map and uid_i in ratings_by_user:
            comp = compute_compatibility(me_map, ratings_by_user[uid_i])
            common_n = comp["common_count"]
            match_pct = comp["match_pct"]

        out.append({
            "user_id": uid_i,
            "nickname": nick,
            "rated_count": int(row[2] or 0),
            "avg_score": round(float(row[3] or 0), 2),
            "follower_count": int(row[4] or 0),
            "following_count": int(row[5] or 0),
            "is_following": is_fwing,
            "is_followed_by": is_fwer,
            "common_count": common_n,
            "match_pct": match_pct,
        })

    if tab == "all":
        out.sort(key=lambda x: (
            1 if x["match_pct"] is not None else 0,
            x["match_pct"] or 0,
            x["common_count"],
            x["rated_count"],
            x["follower_count"],
        ), reverse=True)
    else:
        out.sort(key=lambda x: (x["match_pct"] or -1, x["rated_count"]), reverse=True)

    return jsonify({
        "ok": True,
        "me_following_count": my_following_cnt,
        "me_follower_count": my_follower_cnt,
        "me_rated_count": len(me_map),
        "users": out[:60],
    })


@bp.route("/api/social/user/<int:target_uid>", methods=["GET"])
def social_user_profile(target_uid):
    """특정 회원의 시네필 프로필, 팔로우 상태, 나와의 취향 궁합 심층 분석을 반환합니다."""
    _ensure_table()
    me = session.get("user_id")

    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, nickname FROM users WHERE id = %s", (target_uid,))
            urow = cur.fetchone()
            if not urow or not (urow[1] or "").strip():
                return jsonify({"ok": False, "error": "회원을 찾을 수 없습니다"}), 404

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
                WHERE user_id = %s AND score IS NOT NULL AND score > 0
                ORDER BY updated_at DESC
                """,
                (target_uid,),
            )
            t_rows = cur.fetchall()

            me_map = {}
            if me and int(me) != target_uid:
                cur.execute(
                    "SELECT tmdb_id, score FROM records WHERE user_id = %s AND score IS NOT NULL AND score > 0",
                    (me,),
                )
                me_map = {int(r[0]): float(r[1]) for r in cur.fetchall()}

    their_map = {}
    their_meta = {}
    comment_cnt = 0
    recent_ratings = []
    for r in t_rows:
        tid = int(r[0])
        sc = float(r[1])
        cmt = str(r[2] or "").strip()
        sp = bool(r[3])
        wat = r[4].isoformat() if (r[4] and getattr(r[4], "year", 9999) >= 1971) else ""
        uat = r[5].isoformat() if r[5] else ""
        their_map[tid] = sc
        their_meta[tid] = {"comment": cmt, "spoiler": sp, "watched_at": wat, "updated_at": uat}
        if cmt:
            comment_cnt += 1
        if len(recent_ratings) < 15:
            recent_ratings.append({
                "tmdb_id": tid,
                "score": sc,
                "comment": cmt,
                "spoiler": sp,
                "watched_at": wat,
                "updated_at": uat,
            })

    rated_cnt = len(their_map)
    avg_sc = round(sum(their_map.values()) / rated_cnt, 2) if rated_cnt else 0.0
    std_sc = 0.0
    if rated_cnt >= 2:
        var = sum((v - avg_sc) ** 2 for v in their_map.values()) / rated_cnt
        std_sc = round(math.sqrt(var), 2)

    is_me = bool(me and int(me) == target_uid)
    compat = None
    if me and not is_me:
        compat = compute_compatibility(me_map, their_map, their_meta)

    return jsonify({
        "ok": True,
        "user": {
            "user_id": int(urow[0]),
            "nickname": str(urow[1]).strip(),
            "rated_count": rated_cnt,
            "avg_score": avg_sc,
            "std_score": std_sc,
            "comment_count": comment_cnt,
            "follower_count": follower_cnt,
            "following_count": following_cnt,
            "is_following": is_following,
            "is_followed_by": is_followed_by,
            "is_me": is_me,
        },
        "logged_in": bool(me),
        "compatibility": compat,
        "recent_ratings": recent_ratings,
    })


@bp.route("/api/social/follow/<int:target_uid>", methods=["POST", "DELETE"])
def social_follow_toggle(target_uid):
    """특정 회원을 팔로우(POST)하거나 언팔로우(DELETE)합니다."""
    uid = session.get("user_id")
    if not uid:
        return jsonify({"ok": False, "error": "로그인이 필요합니다"}), 401
    if int(uid) == int(target_uid):
        return jsonify({"ok": False, "error": "자기 자신은 팔로우할 수 없습니다"}), 400
    _ensure_table()

    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM users WHERE id = %s", (target_uid,))
            if not cur.fetchone():
                return jsonify({"ok": False, "error": "회원을 찾을 수 없습니다"}), 404
            if request.method == "POST":
                cur.execute(
                    "INSERT INTO user_follows (follower_id, following_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                    (uid, target_uid),
                )
                is_fwing = True
            else:
                cur.execute(
                    "DELETE FROM user_follows WHERE follower_id = %s AND following_id = %s",
                    (uid, target_uid),
                )
                is_fwing = False

            cur.execute("SELECT COUNT(*)::int FROM user_follows WHERE following_id = %s", (target_uid,))
            target_fwers = int((cur.fetchone() or [0])[0] or 0)
            cur.execute("SELECT COUNT(*)::int FROM user_follows WHERE follower_id = %s", (uid,))
            me_fwing = int((cur.fetchone() or [0])[0] or 0)
        conn.commit()

    return jsonify({
        "ok": True,
        "target_uid": int(target_uid),
        "is_following": is_fwing,
        "target_follower_count": target_fwers,
        "me_following_count": me_fwing,
    })


@bp.route("/api/social/feed", methods=["GET"])
def social_follow_feed():
    """팔로우한 시네필들의 최근 별점·코멘트·커스텀 리스트·3D 상영관 타임라인 (알림 없음)."""
    me = session.get("user_id")
    if not me:
        return jsonify({"ok": True, "logged_in": False, "following_count": 0, "items": []})
    _ensure_table()
    feed = []
    following_ids = []
    meta_map = {}
    with _db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT followee_id FROM user_follows WHERE follower_id = %s", (int(me),))
            following_ids = [int(r[0]) for r in cur.fetchall()]
            if not following_ids:
                return jsonify({"ok": True, "logged_in": True, "following_count": 0, "items": []})

            # 1) 팔로잉 회원들의 최근 별점/코멘트 기록
            cur.execute(
                """
                SELECT r.user_id, COALESCE(NULLIF(trim(u.nickname), ''), NULLIF(trim(u.name), ''), '시네필') AS nick,
                       r.tmdb_id, r.score, COALESCE(r.comment, ''), r.updated_at
                FROM records r
                JOIN users u ON u.id = r.user_id
                WHERE r.user_id = ANY(%s) AND r.score > 0
                ORDER BY r.updated_at DESC
                LIMIT 30
                """,
                (following_ids,),
            )
            rec_rows = cur.fetchall()
            tids = sorted({int(r[2]) for r in rec_rows if r[2]})
            if tids:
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
                        (tids,),
                    )
                    for tid, title, yr, pp in cur.fetchall():
                        if tid and tid not in meta_map:
                            meta_map[int(tid)] = {"title": str(title or ""), "year": str(yr or ""), "poster_path": str(pp or "")}
                except Exception:
                    pass
                miss = [t for t in tids if t not in meta_map]
                if miss:
                    try:
                        cur.execute("SELECT tmdb_id, poster_path, year FROM collection_posters WHERE tmdb_id = ANY(%s)", (miss,))
                        for tid, pp, yr in cur.fetchall():
                            if tid and int(tid) not in meta_map:
                                meta_map[int(tid)] = {"title": "", "year": str(yr or ""), "poster_path": str(pp or "")}
                    except Exception:
                        pass
            for uid, nick, tid, sc, cmt, ts in rec_rows:
                mm = meta_map.get(int(tid), {})
                feed.append({
                    "kind": "rating",
                    "user_id": int(uid),
                    "nickname": str(nick),
                    "tmdb_id": int(tid),
                    "title": mm.get("title") or "",
                    "year": mm.get("year") or "",
                    "poster_path": mm.get("poster_path") or "",
                    "score": float(sc or 0),
                    "comment": str(cmt or "")[:240],
                    "at": ts.isoformat() if ts else "",
                })

            # 2) 팔로잉 회원들의 공개 커스텀 3D 상영관
            try:
                cur.execute(
                    """
                    SELECT id, user_id, author_name, name, description, updated_at
                    FROM custom_theaters
                    WHERE user_id = ANY(%s) AND is_public = true
                    ORDER BY updated_at DESC
                    LIMIT 10
                    """,
                    (following_ids,),
                )
                for cid, uid, nick, cname, desc, ts in cur.fetchall():
                    feed.append({
                        "kind": "theater",
                        "user_id": int(uid),
                        "nickname": str(nick),
                        "theater_id": int(cid),
                        "title": str(cname),
                        "comment": str(desc or "")[:160],
                        "at": ts.isoformat() if ts else "",
                    })
            except Exception:
                pass

            # 3) 팔로잉 회원들의 공개 커스텀 영화 리스트
            try:
                cur.execute(
                    """
                    SELECT l.id, l.user_id, COALESCE(NULLIF(trim(u.nickname), ''), NULLIF(trim(u.name), ''), '시네필') AS nick,
                           l.title, l.description, l.updated_at
                    FROM user_lists l
                    JOIN users u ON u.id = l.user_id
                    WHERE l.user_id = ANY(%s) AND l.is_public = true
                    ORDER BY l.updated_at DESC
                    LIMIT 10
                    """,
                    (following_ids,),
                )
                for lid, uid, nick, ltitle, desc, ts in cur.fetchall():
                    feed.append({
                        "kind": "list",
                        "user_id": int(uid),
                        "nickname": str(nick),
                        "list_id": int(lid),
                        "title": str(ltitle),
                        "comment": str(desc or "")[:160],
                        "at": ts.isoformat() if ts else "",
                    })
            except Exception:
                pass

    feed.sort(key=lambda x: x.get("at") or "", reverse=True)
    return jsonify({
        "ok": True,
        "logged_in": True,
        "following_count": len(following_ids),
        "items": feed[:40],
    })
