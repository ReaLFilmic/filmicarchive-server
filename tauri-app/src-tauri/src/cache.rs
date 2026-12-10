use rusqlite::{params, Connection};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

pub struct LocalCache {
    conn: Mutex<Connection>,
}

#[derive(Serialize)]
pub struct CacheHit {
    pub value: String,
    pub fresh: bool,
    pub age_sec: i64,
}

fn now_sec() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

impl LocalCache {
    pub fn open(db_path: PathBuf) -> Result<Self, String> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let conn = Connection::open(db_path).map_err(|e| e.to_string())?;
        let _ = conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             CREATE TABLE IF NOT EXISTS kv_cache (
                 cache_key TEXT PRIMARY KEY,
                 value TEXT NOT NULL,
                 updated_at INTEGER NOT NULL,
                 ttl_sec INTEGER NOT NULL
             );
             CREATE TABLE IF NOT EXISTS app_meta (
                 meta_key TEXT PRIMARY KEY,
                 meta_val TEXT NOT NULL
             );",
        );
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn get(&self, key: &str) -> Result<Option<CacheHit>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT value, updated_at, ttl_sec FROM kv_cache WHERE cache_key = ?1")
            .map_err(|e| e.to_string())?;
        let mut rows = stmt.query(params![key]).map_err(|e| e.to_string())?;
        if let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let value: String = row.get(0).map_err(|e| e.to_string())?;
            let updated_at: i64 = row.get(1).map_err(|e| e.to_string())?;
            let ttl_sec: i64 = row.get(2).map_err(|e| e.to_string())?;
            let age = (now_sec() - updated_at).max(0);
            // 최대 14일 이내의 stale 캐시는 SWR 용도로 즉시 반환
            if age <= ttl_sec.max(86400 * 14) {
                return Ok(Some(CacheHit {
                    value,
                    fresh: age <= ttl_sec,
                    age_sec: age,
                }));
            }
        }
        Ok(None)
    }

    pub fn set(&self, key: &str, value: &str, ttl_sec: i64) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO kv_cache (cache_key, value, updated_at, ttl_sec)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(cache_key) DO UPDATE SET
               value = excluded.value,
               updated_at = excluded.updated_at,
               ttl_sec = excluded.ttl_sec",
            params![key, value, now_sec(), ttl_sec.max(30)],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn clear_auth_caches(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM kv_cache WHERE cache_key LIKE 'http:u:%'", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_meta(&self, key: &str) -> Result<Option<String>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT meta_val FROM app_meta WHERE meta_key = ?1")
            .map_err(|e| e.to_string())?;
        let mut rows = stmt.query(params![key]).map_err(|e| e.to_string())?;
        if let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let val: String = row.get(0).map_err(|e| e.to_string())?;
            return Ok(Some(val));
        }
        Ok(None)
    }

    pub fn set_meta(&self, key: &str, val: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO app_meta (meta_key, meta_val) VALUES (?1, ?2)
             ON CONFLICT(meta_key) DO UPDATE SET meta_val = excluded.meta_val",
            params![key, val],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn del_meta(&self, key: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM app_meta WHERE meta_key = ?1", params![key])
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}
