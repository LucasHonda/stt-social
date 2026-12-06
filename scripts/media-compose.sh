#!/bin/bash
set -eu
base="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
exec docker compose --env-file "$base/config/media.env" -f "$base/docker-compose.yml" "$@"
