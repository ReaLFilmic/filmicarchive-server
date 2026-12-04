# migrate7.py — 상영회 예약 & 자유게시판 연동 표(screenings)를 만듭니다.
# (실행을 잊어도 서버가 처음 쓸 때 스스로 만듭니다.)

from db import connect

SQL = """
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
CREATE INDEX IF NOT EXISTS screenings_start ON screenings (start_at DESC);
CREATE INDEX IF NOT EXISTS screenings_post ON screenings (post_id);
"""

with connect() as conn:
    with conn.cursor() as cur:
        cur.execute(SQL)
    conn.commit()

print("상영회 예약 표(screenings)를 만들었습니다")
