#!/bin/bash
set -eu
umask 077
exec /data/apps/stt-social/bin/rclone --config /data/apps/stt-social/config/rclone.conf config
