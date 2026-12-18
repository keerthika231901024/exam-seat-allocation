#!/usr/bin/env bash
# One-time setup of the Examination Seat Allocation System on a fresh Ubuntu 22.04/24.04
# server (e.g. Oracle Cloud "Always Free"). Run it again any time to update to the
# latest code from GitHub; data in the database is kept.
#
#   curl -fsSL https://raw.githubusercontent.com/keerthika231901024/exam-seat-allocation/main/deploy/server-setup.sh | sudo bash -s -- your-name.duckdns.org
#
# The domain must already point to this server's public IP address.
set -euo pipefail

DOMAIN="${1:-}"
REPO="https://github.com/keerthika231901024/exam-seat-allocation.git"
APP_DIR="/opt/exam-seat-allocation"
APP_USER="examseat"

if [[ $EUID -ne 0 ]]; then echo "Run with sudo." >&2; exit 1; fi
if [[ -z "$DOMAIN" ]]; then echo "Usage: sudo bash server-setup.sh <your-domain>" >&2; exit 1; fi

echo "==> Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl git ca-certificates gnupg build-essential python3 iptables-persistent debian-keyring debian-archive-keyring apt-transport-https

if ! command -v node >/dev/null || [[ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]]; then
  echo "==> Installing Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if ! command -v caddy >/dev/null; then
  echo "==> Installing Caddy (HTTPS web server)"
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

echo "==> Opening ports 80 and 443 in the server firewall"
for p in 80 443; do
  iptables -C INPUT -p tcp --dport "$p" -m state --state NEW -j ACCEPT 2>/dev/null \
    || iptables -I INPUT 5 -p tcp --dport "$p" -m state --state NEW -j ACCEPT
done
netfilter-persistent save

echo "==> Getting the code"
id -u "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin "$APP_USER"
if [[ -d "$APP_DIR/.git" ]]; then
  sudo -u "$APP_USER" git -C "$APP_DIR" pull --ff-only
else
  mkdir -p "$APP_DIR" && chown "$APP_USER:$APP_USER" "$APP_DIR"
  sudo -u "$APP_USER" git clone "$REPO" "$APP_DIR"
fi

echo "==> Installing dependencies and building the website"
cd "$APP_DIR"
sudo -u "$APP_USER" npm --prefix backend ci --omit=dev
sudo -u "$APP_USER" npm --prefix frontend ci
sudo -u "$APP_USER" npm --prefix frontend run build

ENV_FILE="$APP_DIR/backend/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  cat > "$ENV_FILE" <<EOF
NODE_ENV=production
PORT=4000
APP_URL=https://$DOMAIN
TRUST_PROXY=1
DATABASE_PATH=../database/data/seat_allocation.db
EOF
else
  sed -i "s#^APP_URL=.*#APP_URL=https://$DOMAIN#" "$ENV_FILE"
fi
chown "$APP_USER:$APP_USER" "$ENV_FILE" && chmod 600 "$ENV_FILE"

sudo -u "$APP_USER" NODE_ENV=production npm --prefix backend run migrate

echo "==> Running the app as a service (starts on boot, restarts on crash)"
cat > /etc/systemd/system/exam-seat-allocation.service <<EOF
[Unit]
Description=Examination Seat Allocation System
After=network.target

[Service]
User=$APP_USER
WorkingDirectory=$APP_DIR/backend
Environment=NODE_ENV=production
ExecStart=/usr/bin/node src/server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable exam-seat-allocation
systemctl restart exam-seat-allocation

echo "==> Configuring HTTPS for $DOMAIN"
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
	encode gzip
	reverse_proxy 127.0.0.1:4000
}
EOF
systemctl reload caddy || systemctl restart caddy

sleep 3
if curl -fsS -o /dev/null http://127.0.0.1:4000/; then
  echo
  echo "Done. Website: https://$DOMAIN"
  echo "If no admin exists yet, create one (you will type the password):"
  echo "  cd $APP_DIR && sudo -u $APP_USER NODE_ENV=production npm run create-admin -- --email admin@example.com --name \"Administrator\""
else
  echo "The app did not start. Check: sudo journalctl -u exam-seat-allocation -n 50" >&2
  exit 1
fi
