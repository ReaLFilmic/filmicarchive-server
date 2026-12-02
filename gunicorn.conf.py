# gunicorn.conf.py — gunicorn 이 실행 폴더에서 이 파일을 저절로 읽습니다 (시작 명령은 그대로 두세요)
#
# 온라인 시네마(watch.py)는 방 상태를 메모리에 들고 있고, 실시간 연결(SSE)을 오래 열어 둡니다.
#   workers = 1  일꾼이 둘이면 방이 둘로 갈라져 서로 안 보입니다. 반드시 1개.
#   threads      연결 하나가 스레드 하나를 붙잡습니다. 동시에 접속할 사람 수보다 넉넉하게.
#   worker_class gthread  스레드를 쓰는 일꾼
import os

workers = 1
worker_class = "gthread"
threads = int(os.environ.get("GUNICORN_THREADS", "200"))
timeout = 120
graceful_timeout = 20
keepalive = 75
