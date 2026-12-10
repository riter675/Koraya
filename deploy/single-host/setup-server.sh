#!/usr/bin/env bash
# One-time preparation of a fresh Ubuntu 24.04 server (Hetzner Cloud CAX/CX, Oracle Cloud Ampere A1 or any VM). Run as the default user:
#   curl is NOT used to fetch this script: clone the repository first, then  sudo ./deploy/single-host/setup-server.sh
# What it does: security updates (and automatic ones), SSH key-only login, host firewall (22/80/443 only),
# Docker Engine from Docker's signed apt repository, swap, daily backup schedule.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "run with sudo" >&2; exit 1; }
user="${SUDO_USER:?run through sudo from the deploying user}"
repo="$(cd "$(dirname "$0")/../.." && pwd)"

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get -y -q upgrade
apt-get install -y -q ca-certificates curl git unattended-upgrades fail2ban

# Automatic security updates; reboot at 04:00 UTC when a kernel update needs it.
cat > /etc/apt/apt.conf.d/52koraya-unattended <<'CONF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:00";
CONF
systemctl enable --now unattended-upgrades

# SSH: keys only, no root login.
cat > /etc/ssh/sshd_config.d/10-koraya.conf <<'CONF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
CONF
systemctl reload ssh
systemctl enable --now fail2ban

# Host firewall: SSH, HTTP and HTTPS only. Use the provider's firewall as well (Hetzner Cloud Firewall, OCI
# security list) with the same three ports.
if grep -q -- '-j REJECT' <<< "$(iptables -S INPUT)"; then
  # Oracle's Ubuntu images ship iptables rules that reject everything but SSH: open 80/443 before that REJECT.
  apt-get install -y -q netfilter-persistent iptables-persistent
  for p in 80 443; do
    iptables -C INPUT -p tcp --dport $p -m state --state NEW -j ACCEPT 2>/dev/null \
      || iptables -I INPUT 5 -p tcp --dport $p -m state --state NEW -j ACCEPT
  done
  iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null || iptables -I INPUT 5 -p udp --dport 443 -j ACCEPT
  netfilter-persistent save
else
  # Other images (Hetzner, generic Ubuntu): empty INPUT chain, so use ufw. Docker's published ports bypass ufw;
  # the compose file publishes only 80/443 (and Mailpit on 127.0.0.1), so this stays consistent.
  apt-get install -y -q ufw
  ufw default deny incoming
  ufw default allow outgoing
  ufw allow 22/tcp
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw allow 443/udp
  ufw --force enable
fi

# Docker Engine from Docker's apt repository (signed).
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
# shellcheck source=/dev/null
. /etc/os-release
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update -q
apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
cat > /etc/docker/daemon.json <<'CONF'
{ "log-driver": "local", "log-opts": { "max-size": "20m", "max-file": "5" }, "live-restore": true }
CONF
systemctl restart docker
usermod -aG docker "$user"

# 4 GB swap: room for the API build next to the running stack.
if ! grep -q /swapfile <<< "$(swapon --show)"; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# Backups (no-op until backup.env exists): differential daily, full on Sunday, 02:00 UTC.
cat > /etc/cron.d/koraya-backup <<CONF
0 2 * * 1-6 $user $repo/deploy/single-host/backup.sh diff >> /var/log/koraya-backup.log 2>&1
0 2 * * 0   $user $repo/deploy/single-host/backup.sh full >> /var/log/koraya-backup.log 2>&1
CONF
touch /var/log/koraya-backup.log && chown "$user" /var/log/koraya-backup.log

echo "Done. Log out and back in (docker group), then: cd $repo/deploy/single-host && ./init-secrets.sh <host> && ./deploy.sh"
