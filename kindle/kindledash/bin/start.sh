#!/bin/sh
# 啟動看板（由書庫裡的「日曆天氣看板」scriptlet 呼叫）。
# 看板執行時系統 UI 會被關掉；要離開看板，請長按電源鍵約 10 秒重新開機。
DIR="$(cd "$(dirname "$0")" && pwd)"
"$DIR/stop.sh" --keep-ui >/dev/null 2>&1
# 脫離 scriptlet 的行程群組，避免系統 UI 關掉時一起被結束
if command -v setsid >/dev/null 2>&1; then
  setsid nohup sh "$DIR/dash.sh" loop >/dev/null 2>&1 < /dev/null &
else
  nohup sh "$DIR/dash.sh" loop >/dev/null 2>&1 < /dev/null &
fi
