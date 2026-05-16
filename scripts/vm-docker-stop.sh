#!/usr/bin/env bash
# Остановка Zavalinka на ВМ (docker compose и/или контейнер zavalinka).
# На сервере в корне репозитория: bash scripts/vm-docker-stop.sh
# С ноутбука: ssh user@your-server 'cd ~/zavalinka && bash scripts/vm-docker-stop.sh'

set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

docker compose down --remove-orphans 2>/dev/null || true
docker-compose down --remove-orphans 2>/dev/null || true
docker stop zavalinka 2>/dev/null || true
docker rm zavalinka 2>/dev/null || true

# Имена вроде zavalinka-app (compose с другим project name)
while read -r id; do
  [[ -z "$id" ]] && continue
  docker stop "$id" 2>/dev/null || true
  docker rm "$id" 2>/dev/null || true
done < <(docker ps -aq --filter name=zavalinka 2>/dev/null || true)

echo "Готово: compose down и контейнеры с именем zavalinka* остановлены (если были)."
