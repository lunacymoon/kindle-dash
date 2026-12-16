#!/bin/sh
# 停止看板（透過 SSH 執行）：結束常駐程式並恢復系統 UI。
DIR="$(cd "$(dirname "$0")/.." && pwd)"
PIDFILE="$DIR/state/dash.pid"
if [ -f "$PIDFILE" ]; then
  kill "$(cat "$PIDFILE")" 2>/dev/null
  rm -f "$PIDFILE"
fi
[ "$1" = "--keep-ui" ] && exit 0
lipc-set-prop com.lab126.powerd preventScreenSaver 0 2>/dev/null
if [ -x /etc/init.d/framework ]; then
  /etc/init.d/framework start >/dev/null 2>&1
else
  start lab126_gui >/dev/null 2>&1
fi
