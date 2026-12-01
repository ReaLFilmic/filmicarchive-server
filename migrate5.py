# migrate5.py — 컬렉션 표지 저장소 표를 만듭니다. 한 번만 실행하세요.
# (실행을 잊어도 서버가 처음 쓸 때 스스로 만듭니다. 미리 만들어 두고 싶을 때만 쓰세요.)

from db import connect

SQL = """
CREATE TABLE IF NOT EXISTS collection_posters (
  key         TEXT PRIMARY KEY,          -- "제목|연도"
  tmdb_id     INTEGER,
  poster_path TEXT NOT NULL,             -- "/abc123.jpg" (크기 주소는 화면이 붙입니다)
  year        INTEGER,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
"""

with connect() as conn:
    with conn.cursor() as cur:
        cur.execute(SQL)
    conn.commit()

print("컬렉션 표지 표를 만들었습니다")
