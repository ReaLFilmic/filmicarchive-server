# db.py — 데이터베이스 연결과 표 만들기

import os
import psycopg
from dotenv import load_dotenv

load_dotenv()                        # .env 파일을 읽어 들입니다

URL = os.environ.get("DATABASE_URL")


import contextlib
import queue as _queue
import threading as _threading
import time as _time

_DB_POOL = _queue.LifoQueue(maxsize=12)
_DB_IDLE_MAX_SEC = 120.0
_DB_PING_AFTER_SEC = 25.0


def _open_conn(autocommit=False):
    if not URL:
        raise RuntimeError(".env 에 DATABASE_URL 이 없습니다")
    try:
        return psycopg.connect(
            URL,
            autocommit=autocommit,
            connect_timeout=10,
            keepalives=1,
            keepalives_idle=30,
            keepalives_interval=10,
            keepalives_count=3,
        )
    except (TypeError, psycopg.ProgrammingError):
        return psycopg.connect(URL, autocommit=autocommit)


def _is_conn_usable(cand, last_ts):
    if cand is None or cand.closed or getattr(cand, "broken", False):
        return False
    idle = _time.monotonic() - last_ts
    if idle > _DB_IDLE_MAX_SEC:
        return False
    if idle > _DB_PING_AFTER_SEC:
        try:
            with cand.cursor() as cur:
                cur.execute("SELECT 1")
                cur.fetchone()
            cand.rollback()
        except Exception:
            return False
    return True


@contextlib.contextmanager
def pooled_connect():
    """PostgreSQL SSL 재연결 오버헤드(~250ms)를 없애는 경량 커넥션 풀 (유휴 단절 사전 검증 + 자동 재연결)."""
    if not URL:
        raise RuntimeError(".env 에 DATABASE_URL 이 없습니다")
    conn = None
    while True:
        try:
            item = _DB_POOL.get_nowait()
        except _queue.Empty:
            break
        cand, last_ts = item if isinstance(item, tuple) else (item, 0.0)
        try:
            if _is_conn_usable(cand, last_ts):
                conn = cand
                break
        except Exception:
            pass
        try:
            cand.close()
        except Exception:
            pass
    if conn is None:
        conn = _open_conn(autocommit=False)
    broken = False
    try:
        yield conn
    except Exception:
        broken = True
        try:
            if not conn.closed:
                conn.rollback()
        except Exception:
            pass
        raise
    finally:
        if broken or conn.closed or getattr(conn, "broken", False):
            try:
                conn.close()
            except Exception:
                pass
        else:
            try:
                try:
                    conn.rollback()
                except Exception:
                    conn.close()
                    raise
                _DB_POOL.put_nowait((conn, _time.monotonic()))
            except _queue.Full:
                try:
                    conn.close()
                except Exception:
                    pass
            except Exception:
                try:
                    conn.close()
                except Exception:
                    pass

def connect():
    return _open_conn(autocommit=False)


# 표 두 개를 만듭니다. 이미 있으면 그냥 넘어갑니다.
SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id          SERIAL PRIMARY KEY,
  google_sub  TEXT UNIQUE NOT NULL,
  email       TEXT,
  name        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS records (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tmdb_id     INTEGER NOT NULL,
  score       NUMERIC(2,1),
  comment     TEXT,
  watched_at  DATE,
  status      TEXT,
  spoiler     BOOLEAN NOT NULL DEFAULT false,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, tmdb_id)
);

CREATE TABLE IF NOT EXISTS collection_posters (
  key         TEXT PRIMARY KEY,
  tmdb_id     INTEGER,
  poster_path TEXT NOT NULL,
  year        INTEGER,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS posts (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS post_comments (
  id          SERIAL PRIMARY KEY,
  post_id     INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS post_likes (
  post_id     INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS post_images (
  id          SERIAL PRIMARY KEY,
  post_id     INTEGER REFERENCES posts(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mime        TEXT NOT NULL,
  data        BYTEA NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS screenings (
  room_code     TEXT PRIMARY KEY,
  post_id       INTEGER REFERENCES posts(id) ON DELETE SET NULL,
  host_user_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  host_key      TEXT NOT NULL,
  title         TEXT NOT NULL,
  theme         TEXT NOT NULL DEFAULT 'classic',
  control       TEXT NOT NULL DEFAULT 'host',
  max_people    INTEGER NOT NULL DEFAULT 30,
  start_at      TIMESTAMPTZ NOT NULL,
  media_json    JSONB,
  lp_json       JSONB,
  started       BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS critics_cache (
  cache_key     TEXT PRIMARY KEY,
  payload       JSONB NOT NULL,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at    TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS quiz_stills_cache (
  tmdb_id       INTEGER PRIMARY KEY,
  source        TEXT NOT NULL,
  stills        JSONB NOT NULL,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS talk_messages (
  id          SERIAL PRIMARY KEY,
  tmdb_id     INTEGER NOT NULL,
  movie_title TEXT NOT NULL DEFAULT '',
  poster_path TEXT NOT NULL DEFAULT '',
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body        TEXT NOT NULL,
  spoiler     BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_talk_tmdb_id ON talk_messages (tmdb_id, id DESC);

CREATE TABLE IF NOT EXISTS user_follows (
  follower_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  following_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id <> following_id)
);
CREATE INDEX IF NOT EXISTS idx_follows_following ON user_follows (following_id);

CREATE TABLE IF NOT EXISTS curated_resolve_cache (
  cache_key   TEXT PRIMARY KEY,
  payload     JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_records_user_updated ON records (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_records_tmdb ON records (tmdb_id);
CREATE INDEX IF NOT EXISTS idx_posts_active_id ON posts (id DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_post_comments_post ON post_comments (post_id, id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_post_likes_user ON post_likes (user_id, post_id);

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

CREATE TABLE IF NOT EXISTS custom_theaters (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  config      JSONB NOT NULL,
  is_public   BOOLEAN NOT NULL DEFAULT true,
  use_count   INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS custom_theater_likes (
  theater_id  INTEGER NOT NULL REFERENCES custom_theaters(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (theater_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_custom_theaters_pub ON custom_theaters (updated_at DESC) WHERE is_public = true;
CREATE INDEX IF NOT EXISTS idx_custom_theaters_user ON custom_theaters (user_id, updated_at DESC);
"""


def init():
    with connect() as conn:
        with conn.cursor() as cur:
            cur.execute(SCHEMA)
        conn.commit()
    print("표를 만들었습니다 (또는 이미 있습니다)")


if __name__ == "__main__":
    init()
