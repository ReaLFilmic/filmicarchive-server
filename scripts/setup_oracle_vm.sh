#!/usr/bin/env bash
# scripts/setup_oracle_vm.sh — 오라클 클라우드(서울/춘천 Ubuntu) 수집기 자동 세팅 스크립트
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${APP_DIR}/.env.r2"

echo "=== 1. Python 가상환경 및 의존성 설치 ==="
sudo apt-get update -qq
sudo apt-get install -y -qq python3-venv python3-pip curl

if [ ! -d "${APP_DIR}/.venv" ]; then
  python3 -m venv "${APP_DIR}/.venv"
fi
"${APP_DIR}/.venv/bin/pip" install -q --upgrade pip
"${APP_DIR}/.venv/bin/pip" install -q -r "${APP_DIR}/scripts/requirements-collector.txt"

echo "=== 2. 국내 IP 극장 API 생존 진단 ==="
"${APP_DIR}/.venv/bin/python" "${APP_DIR}/scripts/probe_theaters.py"

if [ ! -f "${ENV_FILE}" ]; then
  cat > "${ENV_FILE}" <<'EOF'
R2_ACCOUNT_ID=여기에_Cloudflare_Account_ID
R2_ACCESS_KEY_ID=여기에_R2_Access_Key_ID
R2_SECRET_ACCESS_KEY=여기에_R2_Secret_Access_Key
R2_BUCKET=filmicarchive-theaters
EOF
  chmod 600 "${ENV_FILE}"
  echo ""
  echo "[안내] ${ENV_FILE} 템플릿을 생성했습니다."
  echo "       nano ${ENV_FILE} 로 R2 키 4개를 채운 뒤 아래 명령으로 타이머를 켜세요:"
  echo "       sudo systemctl enable --now filmic-theaters.timer"
fi

echo "=== 3. systemd 서비스 & 30분 타이머 등록 ==="
RUN_USER="$(id -un)"

sudo tee /etc/systemd/system/filmic-theaters.service >/dev/null <<EOF
[Unit]
Description=FILM ARCHIVE Nationwide Theater Schedule Collector -> Cloudflare R2
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=${RUN_USER}
WorkingDirectory=${APP_DIR}
EnvironmentFile=${ENV_FILE}
ExecStart=${APP_DIR}/.venv/bin/python ${APP_DIR}/scripts/build_theaters_snapshot.py --days 4 --workers 8 --upload-r2 --prune-hours 24
TimeoutStartSec=480
Nice=10
EOF

sudo tee /etc/systemd/system/filmic-theaters.timer >/dev/null <<'EOF'
[Unit]
Description=Run FILM ARCHIVE Theater Collector every 30 minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=30min
RandomizedDelaySec=45s
Persistent=true

[Install]
WantedBy=timers.target
EOF

sudo systemctl daemon-reload
echo ""
echo "=== 세팅 완료 ==="
echo "1) R2 키 입력:     nano ${ENV_FILE}"
echo "2) 수동 1회 테스트: sudo systemctl start filmic-theaters.service && journalctl -u filmic-theaters -n 40 --no-pager"
echo "3) 30분 자동 시작: sudo systemctl enable --now filmic-theaters.timer"
