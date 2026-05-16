#!/usr/bin/env bash
# =============================================================================
# Деплой в облако (Docker): снаружи порт 80 → в контейнере приложение на 8080.
# =============================================================================
#
# С ноутбука (код + сборка на ВМ): в .env задайте DEPLOY_SSH, затем:
#   bash scripts/vm-docker-deploy.sh
# Скрипт сделает rsync репозитория на ВМ и по SSH запустит сборку контейнера там.
#
# Облако (Yandex Cloud и др.):
#   • В группе безопасности ВМ откройте входящий TCP 80 (и SSH).
#   • На ВМ в каталоге деплоя должен быть файл .env с PUBLIC_URL=… (не копируем с ноутбука).
#   • На ВМ не должно занимать порт 80 другой сервис.
#
# Только на сервере (без rsync): не задавайте DEPLOY_SSH или используйте уже склонированный код:
#   bash scripts/vm-docker-deploy.sh
#
# Переменные (в .env или export):
#   PUBLIC_URL       — URL игры в браузере, например https://game.example.com (на ВМ обязателен)
#   DEPLOY_SSH       — user@host; если задан — сначала rsync, потом SSH-деплой
#   DEPLOY_REMOTE_DIR — каталог под домашним каталогом на ВМ (по умолчанию: zavalinka)

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

DEPLOY_REMOTE_DIR="${DEPLOY_REMOTE_DIR:-zavalinka}"

if [[ -n "${DEPLOY_SSH:-}" && -z "${DEPLOY_SKIP_RSYNC:-}" ]]; then
  if ! command -v rsync >/dev/null 2>&1; then
    echo "Нужен rsync (brew install rsync)." >&2
    exit 1
  fi
  echo "Копирую код на ${DEPLOY_SSH}:~/${DEPLOY_REMOTE_DIR}/ …"
  rsync -avz --delete \
    --exclude node_modules \
    --exclude .git \
    --exclude dist \
    --exclude "**/node_modules" \
    --exclude "**/dist" \
    --exclude .env \
    --exclude .DS_Store \
    --exclude .vite \
    --exclude coverage \
    "${ROOT}/" "${DEPLOY_SSH}:~/${DEPLOY_REMOTE_DIR}/"

  echo "Запускаю деплой на ВМ по SSH…"
  ssh ${DEPLOY_SSH_EXTRA_ARGS:-} "${DEPLOY_SSH}" bash -s <<ENDSSH
set -euo pipefail
export DEPLOY_SKIP_RSYNC=1
$(
    if [[ -n "${PUBLIC_URL:-}" ]]; then
      printf "export PUBLIC_URL=%q\n" "${PUBLIC_URL}"
    fi
  )
cd "\$HOME/${DEPLOY_REMOTE_DIR}"
bash scripts/vm-docker-deploy.sh
ENDSSH
  exit 0
fi

if [[ -z "${PUBLIC_URL:-}" ]]; then
  echo "Задайте PUBLIC_URL в .env на ВМ или export PUBLIC_URL=http://…" >&2
  exit 1
fi

if [[ "${PUBLIC_URL}" == *':8080'* ]]; then
  echo "Подсказка: снаружи используется порт 80; в PUBLIC_URL обычно не указывают :8080 (см. .env.example)." >&2
fi

deploy_compose() {
  docker compose up -d --build
  docker compose ps
}

deploy_compose_v1() {
  docker-compose up -d --build
  docker-compose ps
}

deploy_docker_run() {
  echo "Используется docker build + docker run (нет docker compose)." >&2
  docker build -t zavalinka:latest "${ROOT}"
  docker rm -f zavalinka 2>/dev/null || true
  # Порт 80 мог остаться занятым старым контейнером (не только именем zavalinka).
  for id in $(docker ps -q --filter publish=80 2>/dev/null || true); do
    docker stop "$id" 2>/dev/null || true
    docker rm "$id" 2>/dev/null || true
  done
  docker run -d --name zavalinka --restart unless-stopped \
    -p 80:8080 \
    -e PORT=8080 \
    -e PUBLIC_URL="${PUBLIC_URL}" \
    zavalinka:latest
  docker ps --filter name=zavalinka
}

if docker compose version >/dev/null 2>&1; then
  deploy_compose
elif command -v docker-compose >/dev/null 2>&1; then
  deploy_compose_v1
else
  deploy_docker_run
fi

sleep 0.5

if curl -sf "http://127.0.0.1/health" >/dev/null; then
  echo "Health: OK (локально http://127.0.0.1/health, снаружи порт 80)"
else
  echo "Предупреждение: health не ответил — логи: docker compose logs -f  или  docker logs -f zavalinka" >&2
fi

echo "Публичный URL (ссылки в игре): ${PUBLIC_URL}"
