#!/usr/bin/env bash
set -euo pipefail
# Only the official CLI manages its own subscription login. No tokens are exported.
cd /data/apps/stt-social
printf '%s\n' 'Use somente sua própria conta Claude Pro. Não escolha Console/API e não habilite usage credits.'
./scripts/media-compose.sh exec --user 1001:2000 claude-code flock --nonblock /control/auth.lock claude auth login
printf '%s\n' 'Login concluído pelo CLI. Use o dashboard para solicitar status sanitizado; não cole credenciais no chat.'
