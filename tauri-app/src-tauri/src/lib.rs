mod cache;

use base64::Engine as _;
use cache::{CacheHit, LocalCache};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_opener::OpenerExt;

const AUTH_META_KEY: &str = "oauth_bearer_token_v1";

#[tauri::command]
fn cache_get(cache: State<'_, LocalCache>, key: String) -> Result<Option<CacheHit>, String> {
    cache.get(&key)
}

#[tauri::command]
fn cache_set(
    cache: State<'_, LocalCache>,
    key: String,
    value: String,
    ttl_sec: i64,
) -> Result<(), String> {
    cache.set(&key, &value, ttl_sec)
}

#[tauri::command]
fn cache_clear_auth(cache: State<'_, LocalCache>) -> Result<(), String> {
    cache.clear_auth_caches()
}

#[tauri::command]
fn auth_get_token(cache: State<'_, LocalCache>) -> Result<Option<String>, String> {
    cache.get_meta(AUTH_META_KEY)
}

#[tauri::command]
fn auth_clear_token(cache: State<'_, LocalCache>) -> Result<(), String> {
    cache.del_meta(AUTH_META_KEY)
}

#[tauri::command]
fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("허용되지 않은 URL 스킴입니다".into());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn save_export_file(app: AppHandle, filename: String, base64_data: String) -> Result<String, String> {
    let safe_name: String = filename
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || matches!(c, '.' | '-' | '_') {
                c
            } else {
                '_'
            }
        })
        .collect();
    let final_name = if safe_name.is_empty() {
        "film-archive-export.png".to_string()
    } else {
        safe_name
    };
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_data.trim())
        .map_err(|e| e.to_string())?;

    let target_dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().document_dir())
        .or_else(|_| app.path().app_data_dir())
        .map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&target_dir).map_err(|e| e.to_string())?;

    let out_path = target_dir.join(&final_name);
    std::fs::write(&out_path, bytes).map_err(|e| e.to_string())?;
    Ok(final_name)
}

#[tauri::command]
fn app_exit(app: AppHandle) {
    app.exit(0);
}

fn process_deep_links(app: &AppHandle, urls: Vec<url::Url>) {
    for u in urls {
        if u.scheme() != "filmicarchive" {
            continue;
        }
        if let Some((_, tok)) = u.query_pairs().find(|(k, _)| k == "token") {
            let token_str = tok.to_string();
            if !token_str.is_empty() {
                if let Some(c) = app.try_state::<LocalCache>() {
                    let _ = c.set_meta(AUTH_META_KEY, &token_str);
                }
                let _ = app.emit("fa-auth-token", token_str);
                #[cfg(desktop)]
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.unminimize();
                    let _ = w.set_focus();
                }
            }
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_deep_link::init());

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let parsed: Vec<url::Url> = argv
                .into_iter()
                .filter_map(|arg| url::Url::parse(&arg).ok())
                .collect();
            if !parsed.is_empty() {
                process_deep_links(app, parsed);
            }
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }));
    }

    builder
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            let db_path = data_dir.join("filmicarchive_cache.db");
            let local_cache = LocalCache::open(db_path).map_err(std::io::Error::other)?;
            app.manage(local_cache);

            #[cfg(desktop)]
            {
                let _ = app.deep_link().register_all();
            }

            let handle = app.handle().clone();
            if let Ok(Some(start_urls)) = app.deep_link().get_current() {
                process_deep_links(&handle, start_urls);
            }
            app.deep_link().on_open_url(move |event| {
                process_deep_links(&handle, event.urls());
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            cache_get,
            cache_set,
            cache_clear_auth,
            auth_get_token,
            auth_clear_token,
            open_external_url,
            save_export_file,
            app_exit
        ])
        .run(tauri::generate_context!())
        .expect("error while running FILM ARCHIVE Tauri app");
}
