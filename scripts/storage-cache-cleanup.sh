#!/bin/bash
set -eu
exec python3 "$(dirname "$(readlink -f "$0")")/storage.py" cache-cleanup "$@"
