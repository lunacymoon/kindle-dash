#!/bin/sh
# Kindle 看板主程式：醒來 → 開 Wi-Fi → 下載 PNG → 全刷 → 關 Wi-Fi → 設 RTC 鬧鐘 → 休眠。
# 用法：dash.sh loop   常駐（由 start.sh 啟動）
#       dash.sh once   只刷新一次（測試用）

EXT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
. "$EXT_DIR/dash.conf"

ASSETS="$EXT_DIR/assets"
STATE="$EXT_DIR/state"
CURRENT="$STATE/current.png"
TMP="$STATE/download.png"
LOG="$EXT_DIR/log.txt"
PIDFILE="$STATE/dash.pid"
LAST_REFRESH=0

mkdir -p "$STATE"

log() {
  if [ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt 200000 ]; then
    tail -c 100000 "$LOG" > "$LOG.old" && mv "$LOG.old" "$LOG"
  fi
  echo "$(date -u '+%Y-%m-%dT%H:%M:%SZ') $*" >> "$LOG"
}

now() { date +%s; }

# 去掉前導 0，避免 08、09 被當成八進位
num() { echo "$1" | sed "s/^0*//; s/^\$/0/"; }

# 當地時間的 HHMM，例如 0600
local_hhmm() {
  t=$(( ($(now) + TZ_OFFSET) % 86400 ))
  printf '%02d%02d' $(( t / 3600 )) $(( (t % 3600) / 60 ))
}

# ---- 畫面 ----

prepare_screen() {
  # 關掉螢幕保護與系統 UI（狀態列、螢幕保護都由 lab126_gui 畫）
  lipc-set-prop com.lab126.powerd preventScreenSaver 1 2>/dev/null
  if [ -x /etc/init.d/framework ]; then
    /etc/init.d/framework stop >/dev/null 2>&1
  else
    stop lab126_gui >/dev/null 2>&1
  fi
  sleep 2
}

show_full() {
  eips -c >/dev/null 2>&1
  eips -c >/dev/null 2>&1
  eips -f -g "$1" >/dev/null 2>&1
}

# 在既有畫面上疊一條提示（預先產好的中文小圖）
overlay() {
  [ -f "$ASSETS/$1" ] && eips -g "$ASSETS/$1" -x 0 -y "$2" >/dev/null 2>&1
}

# ---- 網路 ----

wifi_on() {
  lipc-set-prop com.lab126.cmd wirelessEnable 1 2>/dev/null
  i=0
  while [ $i -lt "$WIFI_TIMEOUT" ]; do
    state=$(lipc-get-prop com.lab126.wifid cmState 2>/dev/null)
    if [ "$state" = "CONNECTED" ]; then
      # 連上後再等 DNS／DHCP 穩定
      sleep 2
      return 0
    fi
    sleep 1
    i=$((i + 1))
  done
  log "Wi-Fi 連線逾時（最後狀態：$state）"
  return 1
}

wifi_off() {
  lipc-set-prop com.lab126.cmd wirelessEnable 0 2>/dev/null
}

sync_time() {
  [ "$SYNC_TIME" = "1" ] || return 0
  if command -v ntpdate >/dev/null 2>&1 && ntpdate -s pool.ntp.org >/dev/null 2>&1; then
    return 0
  fi
  # 沒有 ntpdate：用伺服器回應的 Date 標頭（GMT）。先走 http://，
  # 時鐘不準時 HTTPS 憑證會驗證失敗，所以對時不能依賴 HTTPS。
  host=$(echo "$IMAGE_URL" | sed -n 's#^[a-z]*://\([^/]*\).*#\1#p')
  d=$(curl -sI --max-time 15 "http://$host/" | grep -i '^date:' | cut -d' ' -f2- | tr -d '\r')
  [ -z "$d" ] && d=$(curl -sI $CURL_OPTS --max-time 15 "$IMAGE_URL" | grep -i '^date:' | cut -d' ' -f2- | tr -d '\r')
  [ -n "$d" ] && date -u -D '%a, %d %b %Y %H:%M:%S GMT' -s "$d" >/dev/null 2>&1
}

png_ok() {
  [ -f "$1" ] || return 1
  size=$(wc -c < "$1")
  [ "$size" -gt 5000 ] || return 1
  magic=$(dd if="$1" bs=8 count=1 2>/dev/null | od -An -tx1 | tr -d ' \n')
  [ "$magic" = "89504e470d0a1a0a" ]
}

download() {
  rm -f "$TMP"
  # 有附 cacert.pem 就用它驗證 HTTPS（Kindle 內建的憑證庫可能太舊）
  ca=""; [ -f "$EXT_DIR/cacert.pem" ] && ca="--cacert $EXT_DIR/cacert.pem"
  # 先拿「為這個刷新時刻做的圖」dash-HHMM.png，沒有再退回 dash.png
  slot_url=$(echo "$IMAGE_URL" | sed "s#dash\.png\$#dash-$1.png#")
  err=$(curl -sSfL $ca $CURL_OPTS --max-time "$DOWNLOAD_TIMEOUT" -o "$TMP" "$slot_url" 2>&1)
  rc=$?
  if [ $rc -ne 0 ] && [ "$slot_url" != "$IMAGE_URL" ]; then
    log "找不到 dash-$1.png（代碼 $rc），改抓 dash.png"
    err=$(curl -sSfL $ca $CURL_OPTS --max-time "$DOWNLOAD_TIMEOUT" -o "$TMP" "$IMAGE_URL" 2>&1)
    rc=$?
  fi
  if [ $rc -ne 0 ]; then
    log "curl 失敗（代碼 $rc）：$(echo "$err" | head -1)"
    return 1
  fi
  png_ok "$TMP" || { log "下載的檔案不是有效的 PNG"; return 1; }
  mv "$TMP" "$CURRENT"
}

battery() {
  b=$(lipc-get-prop com.lab126.powerd battLevel 2>/dev/null)
  [ -z "$b" ] && b=$(gasgauge-info -c 2>/dev/null | tr -dc '0-9')
  echo "${b:-100}"
}

# ---- 一次刷新 ----

refresh() {
  slot=$(nearest_slot_label)
  ok=0
  if wifi_on; then
    sync_time
    if download "$slot"; then ok=1; else log "下載失敗"; fi
  fi
  wifi_off

  if [ $ok -eq 1 ]; then
    show_full "$CURRENT"
    log "已更新（$slot）"
  else
    # 保留上一張；沒有上一張就只清畫面
    [ -f "$CURRENT" ] && show_full "$CURRENT"
    overlay "fail-$slot.png" 776 || overlay "fail.png" 776
  fi

  b=$(battery)
  if [ "$b" -lt "$LOW_BATTERY" ]; then
    overlay "battery-low.png" 8
    log "電量 $b%"
  fi
  LAST_REFRESH=$(now)
}

# 這次刷新對應的時段（例如 0600），給失敗提示用
nearest_slot_label() {
  cur=$(local_hhmm)
  best=""
  for t in $REFRESH_TIMES; do
    hm=$(echo "$t" | tr -d ':')
    # 允許比預定時間早 15 分鐘醒來
    hh=$(num "$(echo "$hm" | cut -c1-2)"); mm=$(num "$(echo "$hm" | cut -c3-4)")
    ch=$(num "$(echo "$cur" | cut -c1-2)"); cm=$(num "$(echo "$cur" | cut -c3-4)")
    if [ $(( hh * 60 + mm )) -le $(( ch * 60 + cm + 15 )) ]; then best=$hm; fi
  done
  [ -z "$best" ] && best=$(echo "$REFRESH_TIMES" | awk '{print $NF}' | tr -d ':')
  echo "$best"
}

# ---- 排程 ----

# 下一個刷新時刻（epoch 秒）
next_refresh() {
  n=$(now)
  local_sod=$(( (n + TZ_OFFSET) % 86400 ))
  day_start=$(( n - local_sod ))
  for t in $REFRESH_TIMES; do
    h=$(echo "$t" | cut -d: -f1); m=$(echo "$t" | cut -d: -f2)
    s=$(( day_start + $(num $h) * 3600 + $(num $m) * 60 ))
    if [ $s -gt $(( n + 60 )) ]; then echo $s; return; fi
  done
  first=$(echo "$REFRESH_TIMES" | awk '{print $1}')
  h=$(echo "$first" | cut -d: -f1); m=$(echo "$first" | cut -d: -f2)
  echo $(( day_start + 86400 + $(num $h) * 3600 + $(num $m) * 60 ))
}

rtc_path() {
  if [ -e "/sys/class/rtc/$RTC_DEV/wakealarm" ]; then echo "/sys/class/rtc/$RTC_DEV/wakealarm"
  else echo "/sys/class/rtc/rtc0/wakealarm"; fi
}

# 睡到指定時刻；回傳 0 = 準時醒來，1 = 提早被喚醒（例如按了電源鍵）
sleep_until() {
  target=$1
  while :; do
    left=$(( target - $(now) ))
    [ $left -le 0 ] && return 0
    if [ $left -le 90 ]; then sleep $left; return 0; fi

    rtc=$(rtc_path)
    echo 0 > "$rtc" 2>/dev/null
    echo "+$left" > "$rtc" 2>/dev/null
    before=$(now)
    sync
    echo mem > /sys/power/state 2>/dev/null
    after=$(now)

    if [ $(( after - before )) -lt 5 ]; then
      # 沒有真的休眠（例如正在 USB 傳輸）：改用一般 sleep，每 5 分鐘再試
      s=$left; [ $s -gt 300 ] && s=300
      sleep $s
      continue
    fi
    if [ $(( target - after )) -gt 120 ] && [ $(( after - LAST_REFRESH )) -gt 120 ]; then
      log "提早喚醒，立即更新"
      return 1
    fi
  done
}

case "$1" in
  loop)
    echo $$ > "$PIDFILE"
    log "看板啟動"
    prepare_screen
    while :; do
      refresh
      sleep_until "$(next_refresh)"
    done
    ;;
  once)
    prepare_screen
    refresh
    ;;
  *)
    echo "用法：$0 loop|once"
    exit 1
    ;;
esac
