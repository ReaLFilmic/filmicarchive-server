# FILM ARCHIVE — Windows (.exe) & Android (.apk) 빌드 가이드 (Tauri 2.0)

## 포함된 핵심 기능 (3가지 요구사항 반영)
1. **Google OAuth 외부 브라우저 로그인 + 딥링크 (`filmicarchive://auth`):**
   - 앱에서 로그인을 누르면 기기 기본 브라우저(Chrome 등)로 `/login?app=1`을 열고, 로그인 완료 시 `filmicarchive://auth?token=...` 딥링크로 앱에 복귀합니다.
   - `app.py (v398)`가 발급한 30일 서명 Bearer 토큰을 Rust SQLite에 저장해 모든 API 요청에 자동 첨부합니다.
2. **로컬 웹 번들 + Rust SQLite 오프라인/SWR 캐시:**
   - `npm run sync:web`이 `../static` 전체를 `tauri-app/dist/`로 번들링하고 `tauri-bridge.js`를 주입합니다.
   - 홈 부트 번들, 연도별 영화사, 극장가 타임머신, 작품 상세 JSON을 로컬 SQLite(`filmicarchive_cache.db`, WAL 모드)에 캐시해 재실행·재진입 시 5ms 수준으로 즉시 표시합니다.
3. **네이티브 플랫폼 보정:**
   - **Android 하드웨어 뒤로가기:** 열린 모달 닫기 → 홈 복귀 → 2초 내 2회 탭 종료 순서로 동작합니다.
   - **파일 저장 브릿지:** Elo TOP 10 PNG, Zine PDF, 콜라주 다운로드를 Rust `save_export_file` 커맨드로 OS 다운로드 폴더에 직접 저장합니다.

---

## 방법 A: 내 PC에 Android Studio 없이 GitHub에서 바로 EXE + APK 빌드 (추천)
1. 이 패치 파일들을 GitHub 저장소 루트(`filmicarchive-server-main`)에 커밋·푸시합니다. (Render 서버도 자동으로 `v398` 반영)
2. GitHub 저장소 상단 **Actions** 탭 → 왼쪽 **Build FILM ARCHIVE Apps (Windows EXE & Android APK)** 선택.
3. 오른쪽 **Run workflow** 버튼 클릭 (약 8~12분 소요).
4. 완료 후 페이지 하단 **Artifacts**에서 아래 두 파일을 내려받습니다:
   - `FILM-ARCHIVE-Windows-EXE` (`.exe` 설치 파일 & `.msi`)
   - `FILM-ARCHIVE-Android-APK` (안드로이드 폰에 바로 설치 가능한 `.apk`)

## 방법 B: 내 Windows PC에서 직접 로컬 빌드
사전 설치: [Node.js 20+](https://nodejs.org/), [Rustup](https://rustup.rs/), Visual Studio Build Tools (C++).

```powershell
cd tauri-app
npm install

# 1) Windows .exe / .msi 빌드
npm run build:win
# 출력: tauri-app/src-tauri/target/release/bundle/nsis/*.exe

# 2) Android .apk 빌드 (Android Studio + NDK + rustup target add aarch64-linux-android 필요)
npm run android:init
npm run build:android
```
