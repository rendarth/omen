# Weekly maintenance — install (one-time, needs your password + browser)

Staged in `~/Projects/maintenance/`. I can't run sudo here, so run these yourself.

## 1. GitHub auth + repo (interactive)

```bash
sudo pacman -S --needed github-cli
gh auth login          # HTTPS + token; pick file-based storage so 5:30am pushes work headless
gh repo create voyager-dotfiles --private --clone ~/voyager-dotfiles
```

Repo name is one variable (`DOTFILES_DIR`) at the top of the script — rename freely.

## 2. Dotfiles layout + first push

```bash
cd ~/voyager-dotfiles
mkdir -p niri noctalia alacritty fish psd maintenance
cp -r ~/.config/niri/* niri/
cp ~/.config/noctalia/* noctalia/ 2>/dev/null
cp -r ~/.config/alacritty/* alacritty/ 2>/dev/null
cp ~/.config/fish/config.fish fish/ 2>/dev/null
cp ~/.config/psd/psd.conf psd/ 2>/dev/null
cp ~/Projects/maintenance/weekly-maintenance.sh maintenance/
printf '.ssh/\n.aws/\n.gnupg/\n*TOKEN*\n*SECRET*\n' > .gitignore
git add -A && git commit -m "initial" && git push -u origin HEAD
```

## 3. Snapper: home config + retention (7 daily / 4 weekly / number 10)

```bash
sudo snapper -c home create-config /home
for c in root home; do
  sudo sed -i 's/^NUMBER_LIMIT=.*/NUMBER_LIMIT="10"/; s/^TIMELINE_LIMIT_HOURLY=.*/TIMELINE_LIMIT_HOURLY="0"/; s/^TIMELINE_LIMIT_DAILY=.*/TIMELINE_LIMIT_DAILY="7"/; s/^TIMELINE_LIMIT_WEEKLY=.*/TIMELINE_LIMIT_WEEKLY="4"/; s/^TIMELINE_LIMIT_MONTHLY=.*/TIMELINE_LIMIT_MONTHLY="0"/; s/^TIMELINE_LIMIT_YEARLY=.*/TIMELINE_LIMIT_YEARLY="0"/' /etc/snapper/configs/$c
done
sudo systemctl enable --now snapper-timeline.timer
snapper -c root get-config; snapper -c home get-config
```

## 4. Install script + timer

```bash
sudo install -m 755 ~/Projects/maintenance/weekly-maintenance.sh /usr/local/bin/weekly-maintenance.sh
sudo install -m 644 ~/Projects/maintenance/systemd/weekly-maintenance.service ~/Projects/maintenance/systemd/weekly-maintenance.timer /etc/systemd/system/
sudo systemd-analyze verify weekly-maintenance.service weekly-maintenance.timer
sudo systemctl daemon-reload
sudo systemctl enable --now weekly-maintenance.timer
systemctl list-timers weekly-maintenance.timer
```

Expect: `NEXT Fri ... 05:30`, `PASSES` n/a until first run.

## 5. Test (runs for real — updates install)

```bash
sudo systemctl start weekly-maintenance.service
journalctl -u weekly-maintenance -e
noctalia msg status | head -5   # notification path sanity
```

First run does a full scrub (slow on ~800G) — normal.

## Notes

* fstrim deliberately absent: `fstrim.timer` already runs weekly + mounts use `discard=async`.
* 1-week gate examples live today: `brave-origin-bin` built Sep 16 would be held until Sep 23.
* Error notifications name the failed step + `alacritty -e opencode ~/.local/state/maintenance/last-run.log`. No auto-click action: `notify-send --wait` would block the service, and `noctalia msg notification-show` takes no action flags — body text is the handoff.
