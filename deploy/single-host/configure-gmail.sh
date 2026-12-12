#!/usr/bin/env bash
# Sends KORAYA's emails through a dedicated Gmail account (free, about 500 messages a day, no domain needed).
#
#   ./configure-gmail.sh            asks for the address and the app password, tests them, writes .env, restarts the API
#   ./configure-gmail.sh --revert   goes back to the local Mailpit catcher (no email leaves the host)
#
# The app password is typed here, never on the command line or in a chat: it does not end up in the shell history
# or the process list. It needs 2-Step Verification on the Google account (Google Account > Security > App passwords).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
env_file="$here/.env"
[ -f "$env_file" ] || { echo "missing $env_file: run ./init-secrets.sh <host> first" >&2; exit 1; }
cd "$here"

# Replaces KEY=... in .env or appends it. Values are written as-is (no quotes): Gmail addresses and app passwords
# contain no character Compose would interpret.
set_key() {
  local key="$1" value="$2" tmp
  tmp="$(mktemp)"
  awk -v k="$key" -v v="$value" 'BEGIN { done = 0 }
    { sub(/\r$/, "") }
    $0 ~ "^" k "=" { if (!done) print k "=" v; done = 1; next }
    { print }
    END { if (!done) print k "=" v }' "$env_file" > "$tmp"
  cat "$tmp" > "$env_file"   # keeps the file's permissions
  rm -f "$tmp"
}

backup="$env_file.bak-$(date +%Y%m%d-%H%M%S)"
cp -p "$env_file" "$backup"
chmod 600 "$backup" 2>/dev/null || true

restart() {
  echo "Restarting the API with the new settings..."
  docker compose up -d app >/dev/null
  for _ in $(seq 1 40); do
    if [ "$(docker inspect -f '{{.State.Health.Status}}' koraya-app-1 2>/dev/null)" = "healthy" ]; then echo "API healthy."; return 0; fi
    sleep 3
  done
  echo "The API did not become healthy: see 'docker compose logs app'. Previous settings saved in $backup" >&2
  return 1
}

if [ "${1:-}" = "--revert" ]; then
  for k in SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASSWORD SMTP_AUTH SMTP_STARTTLS MAIL_FROM; do set_key "$k" ""; done
  restart
  echo "Back to Mailpit: emails stay on this machine. Previous settings saved in $backup"
  exit 0
fi

read -r -p "Dedicated Gmail address (e.g. koraya.notifications@gmail.com): " address
address="$(printf '%s' "$address" | tr -d '[:space:]')"
[[ "$address" =~ ^[A-Za-z0-9._%+-]+@(gmail|googlemail)\.com$ ]] || { echo "Not a Gmail address: $address" >&2; exit 1; }
echo "Paste with Shift+Insert or right-click > Paste (Ctrl+V does not paste in Git Bash)."
password=""
for attempt in 1 2 3; do
  read -r -s -p "App password (16 letters, spaces allowed; hidden): " password; echo
  password="$(printf '%s' "$password" | tr -d '[:space:]')"
  [[ "$password" =~ ^[A-Za-z]{16}$ ]] && break
  # Only the length is shown, never the content.
  echo "Received ${#password} usable characters; expected 16 letters (attempt $attempt/3)." >&2
  password=""
done
[[ -n "$password" ]] || { echo "No valid app password. Create one under Google Account > Security > App passwords." >&2; exit 1; }

echo "Checking the credentials with Gmail (sends one test email to $address)..."
msg="$(mktemp)"; cfg="$(mktemp)"
trap 'rm -f "$msg" "$cfg"' EXIT
printf 'From: KORAYA <%s>\r\nTo: %s\r\nSubject: KORAYA - test d'\''envoi\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nCet e-mail confirme que KORAYA peut envoyer des messages par ce compte Gmail.\r\n' \
  "$address" "$address" > "$msg"
# Credentials go through a temporary config file read by curl, not through its arguments.
printf 'user = "%s:%s"\n' "$address" "$password" > "$cfg"
chmod 600 "$cfg"
if ! curl -sS --max-time 30 --ssl-reqd --url "smtp://smtp.gmail.com:587" -K "$cfg" \
     --mail-from "$address" --mail-rcpt "$address" --upload-file "$msg"; then
  echo "Gmail refused the login: check the address, that 2-Step Verification is on and that this is an app password." >&2
  exit 1
fi
echo "Gmail accepted the test email."

set_key SMTP_HOST smtp.gmail.com
set_key SMTP_PORT 587
set_key SMTP_USER "$address"
set_key SMTP_PASSWORD "$password"
set_key SMTP_AUTH true
set_key SMTP_STARTTLS true
# Gmail rewrites any other sender to the account address: use it from the start so replies and SPF/DMARC line up.
set_key MAIL_FROM "$address"
unset password

restart
echo "Done. KORAYA now sends its emails from $address. Previous settings saved in $backup"
echo "Check: 'Mot de passe oublié' on the site with your own account should deliver an email within a minute."
