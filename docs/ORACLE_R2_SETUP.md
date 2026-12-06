# 자체 전국 극장 시간표 파이프라인 구축 가이드 (오라클 클라우드 + Cloudflare R2)

Render 서버(`nationwide.py`) 코드를 수정하지 않고, 환경변수 `MOVIEBARA_DATA_BASE` 한 줄만 교체해 무비바라에서 완전히 독립하는 가이드입니다.

## 전체 구조

1. **오라클 클라우드 무료 티어 VM (서울 또는 춘천 리전 · 한국 IP)**
   - 30분마다 `scripts/build_theaters_snapshot.py` 실행
   - 전국 CGV · 롯데시네마 · 메가박스 · 영화의전당 · 디트릭스 시간표 수집
   - `nationwide.py` 100% 호환 포맷(`manifest.json` + `objects/<sha256>.json`) 생성 및 자가 검증
2. **Cloudflare R2 (무료 티어: 10GB 저장 · 트래픽 무제한 무료)**
   - 바뀐 오브젝트만 델타 업로드 → 마지막에 `manifest.json` 원자적 교체
3. **Render (`filmicarchive-server`)**
   - 환경변수 `MOVIEBARA_DATA_BASE` = 내 R2 공개 URL (`https://pub-xxxx.r2.dev` 또는 커스텀 도메인)

---

## 1단계: Cloudflare R2 무료 버킷 생성 (약 3분)

1. Cloudflare 대시보드 → **R2 Object Storage** → **Create bucket**
   - 이름: `filmicarchive-theaters` · 위치: **APAC**
2. 버킷 **Settings** → **Public Access** → **R2.dev subdomain** 활성화 (또는 보유 도메인 연결)
   - 발급된 공개 주소(예: `https://pub-xxxxxxxx.r2.dev`)를 메모합니다.
3. R2 메인 화면 우측 **Manage R2 API Tokens** → **Create API token**
   - 권한: **Object Read & Write** · 적용 버킷: `filmicarchive-theaters`
   - 발급된 `Account ID`, `Access Key ID`, `Secret Access Key` 3개를 메모합니다.

---

## 2단계: 오라클 클라우드 서울/춘천 무료 VM 생성 (약 5분)

1. Oracle Cloud 가입 시 홈 리전을 **South Korea Central (Seoul)** 또는 **South Korea North (Chuncheon)** 으로 선택합니다.
2. **Compute → Instances → Create Instance**:
   - 이미지: **Ubuntu 22.04 / 24.04**
   - 셰이프: **VM.Standard.E2.1.Micro** (AMD Always Free, 1GB RAM — 수집기 용도로 충분) 또는 **VM.Standard.A1.Flex** (ARM Always Free)
   - SSH 키 다운로드 후 생성
3. SSH 접속:
   ```bash
   ssh -i <다운로드한키.key> ubuntu@<오라클_VM_공인IP>
   ```

---

## 3단계: 수집기 설치 & 한국 IP 생존 확인 (약 3분)

```bash
git clone https://github.com/<본인계정>/<저장소이름>.git
cd <저장소이름>
bash scripts/setup_oracle_vm.sh
```

- 실행 도중 `probe_theaters.py`가 자동 실행되며 **CGV · 롯데 · 메가박스 · 영화의전당 · 디트릭스 전부 `PASS`**인지 바로 확인할 수 있습니다.
- 이어서 `.env.r2`에 1단계에서 발급받은 키를 입력합니다:
  ```bash
  nano .env.r2
  ```
- (권장) 최초 1회 실행 시 좌표·주소 시드를 함께 채워 `theaters_catalog.json`에 저장합니다:
  ```bash
  set -a && source .env.r2 && set +a
  .venv/bin/python scripts/build_theaters_snapshot.py --days 4 --workers 8 --seed-base https://data.moviebara.com --upload-r2
  ```
- 성공 로그(`[r2] published rev=...`)가 뜨면 30분 자동 타이머를 켭니다:
  ```bash
  sudo systemctl enable --now filmic-theaters.timer
  systemctl list-timers filmic-theaters.timer
  ```

---

## 4단계: Render 전환 & 검증 (1분)

1. 브라우저에서 `https://pub-xxxxxxxx.r2.dev/manifest.json` 이 정상 열리는지 확인합니다.
2. Render 대시보드 → `filmicarchive-server` → **Environment** → 변수 추가:
   - Key: `MOVIEBARA_DATA_BASE`
   - Value: `https://pub-xxxxxxxx.r2.dev` (끝에 `/` 없이)
3. 재배포 완료 후 `https://filmicarchive-server.onrender.com/api/theaters/diag` 를 열어 `base`가 내 R2 주소로 바뀌고 `theaters` 수가 정상인지 확인합니다.

> **1초 롤백 방법:** 문제 발생 시 Render Environment에서 `MOVIEBARA_DATA_BASE` 변수만 삭제하면 즉시 기존 경로로 복구됩니다.
