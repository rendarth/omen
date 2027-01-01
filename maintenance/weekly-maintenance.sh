#!/usr/bin/env bash
# weekly-maintenance.sh — voyager Friday maintenance.
# Runs as root via weekly-maintenance.service. User-level steps drop to $MAINT_USER.
# Order: preflight -> /tmp -> vacuum -> scrub(monthly) -> snapper snapshot
#   -> gated updates -> dotfiles push -> downloads archive -> notify.
# (snapper cleanup intentionally absent: hourly snapper-cleanup.timer owns it.)
# NEVER scrubs/snapshots anything but /, /home, /mnt/enterprise, /mnt/rocinante.
set -euo pipefail

MAINT_USER="${MAINT_USER:-pat}"
LOG="/var/log/weekly-maintenance.log"
USER_LOG="/home/${MAINT_USER}/.local/state/maintenance/last-run.log"
STATE_DIR="/var/lib/weekly-maintenance"
SCRUB_STAMP="${STATE_DIR}/last-scrub"
GATE_DAYS=7
DOTFILES_DIR="/home/${MAINT_USER}/voyager-dotfiles"
CURRENT_STEP="init"

log()  { echo "[$(date '+%F %T')] $*" | tee -a "$LOG"; }
step() { CURRENT_STEP="$*"; log "== $* =="; }

notify_user() { # notify_user <urgency> <summary> <body>
  local urgency="$1" summary="$2" body="$3"
  local uid bus
  uid="$(id -u "$MAINT_USER")"
  bus="unix:path=/run/user/${uid}/bus"
  if [ ! -S "/run/user/${uid}/bus" ]; then
    log "WARN: no user bus, skipping desktop notification"
    return 0
  fi
  runuser -l "$MAINT_USER" -c \
    "DBUS_SESSION_BUS_ADDRESS='${bus}' notify-send -u '${urgency}' '${summary}' '${body}'" 2>>"$LOG" || \
    log "WARN: notify-send failed"
}

fail() {
  local rc=$?
  log "ERROR in step '${CURRENT_STEP}' (exit ${rc})"
  cp "$LOG" "$USER_LOG" 2>/dev/null || true
  chown "${MAINT_USER}:${MAINT_USER}" "$USER_LOG" 2>/dev/null || true
  notify_user critical "Weekly maintenance FAILED" \
    "Step '${CURRENT_STEP}' failed. Open a terminal and run: opencode ${USER_LOG}"
  exit "$rc"
}
trap fail ERR
mkdir -p "$STATE_DIR" "$(dirname "$USER_LOG")"

epoch_now="$(date +%s)"
gate_epoch=$(( epoch_now - GATE_DAYS * 86400 ))

older_than_gate() { # older_than_gate <datestring> -> 0 if date is >= GATE_DAYS old
  local epoch
  epoch="$(date -d "$1" +%s 2>/dev/null)" || return 1
  [ "$epoch" -le "$gate_epoch" ]
}

# ---------- 1. preflight ----------
step "preflight"
failed="$(systemctl --failed --no-legend 2>/dev/null | wc -l)"
[ "$failed" -eq 0 ] || log "WARN: $failed failed system units (continuing)"
df -h / /home | tee -a "$LOG"
for cfg in root home; do
  snapper -c "$cfg" list >/dev/null 2>&1 ||
    { log "ERROR: snapper config '$cfg' missing"; exit 1; }
done

# ---------- 2. /tmp (mtime-gated, never raw rm) ----------
step "tmp-clear"
before="$(du -sh /tmp 2>/dev/null | cut -f1)"
find /tmp -mindepth 1 -xdev -mtime +2 \( -type f -o -type l \) -delete 2>>"$LOG" || true
find /tmp -mindepth 1 -xdev -type d -empty -mtime +2 -delete 2>>"$LOG" || true
log "/tmp was ${before}, now $(du -sh /tmp 2>/dev/null | cut -f1)"

# ---------- 3. vacuum logs + caches ----------
step "vacuum"
journalctl --vacuum-size=500M --vacuum-time=4weeks 2>&1 | tee -a "$LOG"
paccache -rk2 2>&1 | tail -2 | tee -a "$LOG"
paccache -ruk0 2>&1 | tail -2 | tee -a "$LOG"
runuser -l "$MAINT_USER" -c "yay -Sc --noconfirm" 2>&1 | tail -3 | tee -a "$LOG" || true
find /var/lib/systemd/coredump -type f -mtime +30 -delete 2>>"$LOG" || true
flatpak uninstall --system --unused --noninteractive 2>&1 | tee -a "$LOG" || true
runuser -l "$MAINT_USER" -c "flatpak uninstall --user --unused --noninteractive" 2>&1 | tee -a "$LOG" || true
if systemctl is-active --quiet docker.service; then
  docker system prune -f --filter "until=168h" 2>&1 | tail -3 | tee -a "$LOG" || true
fi
log "orphans (report only): $(pacman -Qtdq 2>/dev/null | tr '\n' ' ')"
if command -v fwupdmgr >/dev/null 2>&1; then
  fwupdmgr get-updates 2>&1 | tail -5 | tee -a "$LOG" || true
else
  log "fwupdmgr missing, firmware check skipped"
fi

# ---------- 4. btrfs scrub (monthly gate) ----------
step "scrub"
last_scrub=0
[ -f "$SCRUB_STAMP" ] && last_scrub="$(cat "$SCRUB_STAMP")"
if [ "$(( epoch_now - last_scrub ))" -ge $(( 30 * 86400 )) ]; then
  for mp in / /home /mnt/enterprise /mnt/rocinante; do
    if mountpoint -q "$mp"; then
      log "scrubbing $mp"
      btrfs scrub start -B "$mp" 2>&1 | tail -3 | tee -a "$LOG"
    else
      log "scrub skip: $mp not mounted"
    fi
  done
  echo "$epoch_now" > "$SCRUB_STAMP"
else
  log "scrub skipped (last run $(date -d "@${last_scrub}" '+%F'))"
fi

# ---------- 5. snapper pre-update snapshots ----------
step "snapper-snapshot"
snapper -c root create --cleanup-algorithm number -d "weekly-pre-update $(date '+%F')" 2>&1 | tee -a "$LOG"
snapper -c home create --cleanup-algorithm number -d "weekly-pre-update $(date '+%F')" 2>&1 | tee -a "$LOG"

# ---------- 6. gated updates ----------
step "updates-official"
pacman -Sy 2>&1 | tail -1 | tee -a "$LOG"
queue=()
while read -r pkg _old _arrow _new; do
  [ -n "$pkg" ] || continue
  bdate="$(pacman -Si "$pkg" 2>/dev/null | awk -F': ' '/^Build Date/ {print $2}')"

  if [ -n "$bdate" ] && older_than_gate "$bdate"; then
    queue+=("$pkg")
  else
    log "hold (too new/unknown): $pkg"
  fi
done < <(checkupdates 2>/dev/null || true)
if [ "${#queue[@]}" -gt 0 ]; then
  log "updating ${#queue[@]} official packages >= ${GATE_DAYS}d old"
  pacman -S --noconfirm "${queue[@]}" 2>&1 | tail -3 | tee -a "$LOG"
else
  log "no official packages past gate"
fi

step "updates-aur"
aur_queue=()
while read -r pkg _old _arrow _new; do
  [ -n "$pkg" ] || continue
  bdate="$(runuser -l "$MAINT_USER" -c "yay -Si '$pkg'" 2>/dev/null | awk -F': ' '/^Build Date/ {print $2}')"
  if [ -n "$bdate" ] && older_than_gate "$bdate"; then
    aur_queue+=("$pkg")
  else
    log "hold (too new/unknown): $pkg (AUR)"
  fi
done < <(runuser -l "$MAINT_USER" -c "yay -Qua 2>/dev/null" || true)
if [ "${#aur_queue[@]}" -gt 0 ]; then
  log "updating ${#aur_queue[@]} AUR packages >= ${GATE_DAYS}d old"
  runuser -l "$MAINT_USER" -c "yay -S --noconfirm ${aur_queue[*]}" 2>&1 | tail -3 | tee -a "$LOG"
else
  log "no AUR packages past gate"
fi

step "updates-flatpak"
fp_user_queue=()
while read -r app; do
  [ -n "$app" ] || continue
  rdate="$(runuser -l "$MAINT_USER" -c "flatpak remote-info --user --log flathub '$app'" 2>/dev/null | awk '/^ *Date:/ {print $2, $3; exit}')"
  if [ -n "$rdate" ] && older_than_gate "$rdate"; then
    fp_user_queue+=("$app")
  else
    log "hold (too new/unknown): $app (flatpak-user)"
  fi
done < <(runuser -l "$MAINT_USER" -c "flatpak list --user --app --columns=application 2>/dev/null" || true)
if [ "${#fp_user_queue[@]}" -gt 0 ]; then
  log "updating ${#fp_user_queue[@]} user flatpaks >= ${GATE_DAYS}d old"
  runuser -l "$MAINT_USER" -c "flatpak update --user --noninteractive ${fp_user_queue[*]}" 2>&1 | tail -3 | tee -a "$LOG"
else
  log "no user flatpaks past gate"
fi
if pacman -Q linux-cachyos nvidia-dkms 2>/dev/null | grep -q .; then
  log "NOTE: kernel/NVIDIA may have updated — reboot recommended if versions changed above"
fi

# ---------- 7. dotfiles backup ----------
step "dotfiles"
if [ -d "$DOTFILES_DIR/.git" ]; then
  runuser -l "$MAINT_USER" -c \
    "cd '$DOTFILES_DIR' && git add -A 2>/dev/null; git diff --cached --quiet || git commit -m 'weekly $(date +%F)'" 2>&1 | tee -a "$LOG" || true
  runuser -l "$MAINT_USER" -c "cd '$DOTFILES_DIR' && git push" 2>&1 | tail -2 | tee -a "$LOG" || \
    log "WARN: dotfiles push failed (check gh auth)"
else
  log "dotfiles dir not present ($DOTFILES_DIR), skipping"
fi

# ---------- 8. downloads archive ----------
step "downloads"
archive="/home/${MAINT_USER}/Downloads/Old Downloads/$(date +%Y-%m)"
runuser -l "$MAINT_USER" -c "
  mkdir -p '$archive'
  find \"\$HOME/Downloads\" -maxdepth 1 -type f -mtime +30 -not -path '*/Old Downloads*' -exec mv -t '$archive' {} + 2>/dev/null
  echo \"archived: \$(ls '$archive' 2>/dev/null | wc -l) files in $(basename '$archive')\"
" 2>&1 | tee -a "$LOG"

# ---------- 9. duplicate-purpose app & disk audit ----------
step "duplicate-apps"
ALERTS=()
root_pct="$(df --output=pcent / | tail -1 | tr -dc '0-9')"
if [ "${root_pct:-0}" -ge 75 ]; then
  log "WARN: root partition is at ${root_pct}%!"
  ALERTS+=("Root / is ${root_pct}% full")
fi

installed_pkgs="$(pacman -Qeq 2>/dev/null; runuser -l "$MAINT_USER" -c "flatpak list --user --app --columns=application 2>/dev/null" || true)"
check_dups() {
  local label="$1" pattern="$2"
  local matches count
  matches="$(echo "$installed_pkgs" | grep -E "$pattern" | sort -u || true)"
  count="$(echo "$matches" | grep -c . || true)"
  if [ "$count" -gt 1 ]; then
    local list
    list="$(echo "$matches" | paste -sd ', ' -)"
    log "DUPLICATE ${label} (${count}): ${list}"
    ALERTS+=("${count} ${label}: ${list}")
  fi
}
check_dups "browsers" '^(brave|helium|floorp|firefox|chromium|vivaldi|zen-browser|librewolf)'
check_dups "terminals" '^(alacritty|kitty|ghostty|wezterm|foot|konsole|cosmic-terminal|terminator)$'
check_dups "file-managers" '^(thunar|dolphin|nautilus|nemo|pcmanfm|cosmic-files|dux-files-git)$'
check_dups "3d-slicers" '(BambuStudio|OrcaSlicer|PrusaSlicer|cura)'
check_dups "media-players" '^(vlc|mpv|celluloid|haruna|cosmic-player)$'

# fstrim intentionally absent: fstrim.timer already runs weekly + discard=async mounts.
# snapper cleanup intentionally absent: hourly snapper-cleanup.timer owns number/timeline retention.

# ---------- 10. notify ----------
step "notify"
cp "$LOG" "$USER_LOG"
chown "${MAINT_USER}:${MAINT_USER}" "$USER_LOG"
if [ "${#ALERTS[@]}" -gt 0 ]; then
  alert_summary="$(IFS=' | '; echo "${ALERTS[*]}")"
  notify_user normal "Weekly maintenance (heads-up)" "Done. Check: ${alert_summary}"
else
  notify_user normal "Weekly maintenance" "Weekly maintenance has been completed. Mischief Managed"
fi
log "done"
