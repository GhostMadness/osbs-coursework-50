#!/usr/bin/env bash
# Install on the dedicated course VM. Run from a checked-out release.
set -euo pipefail
umask 022
cd "$(dirname "$0")/.."
[[ $EUID -eq 0 ]] || { echo 'Run sudo bash deploy/install.sh'; exit 1; }
/usr/local/bin/node -e "if(process.versions.node.split('.')[0] !== '24') process.exit(1)"
command -v nginx >/dev/null
command -v systemctl >/dev/null
test -x /usr/local/bin/npm
if [[ -d /opt/filelab && ! -f /opt/filelab/.infrastructure-demo && ! -f /opt/filelab/.variant-50 ]]; then
  echo 'Existing /opt/filelab has no demo or variant 50 marker. Inspect it before installing.' >&2
  exit 1
fi

stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
install -m 644 package*.json "$stage/"
(cd "$stage" && PATH=/usr/local/bin:$PATH /usr/local/bin/npm ci --ignore-scripts --omit=dev)
if ! id filelab >/dev/null 2>&1; then
  useradd --system --user-group --home-dir /var/lib/filelab --shell /usr/sbin/nologin filelab
fi
install -d -m 755 /opt/filelab /var/www/filelab /opt/filelab/public
install -d -o filelab -g filelab -m 750 /var/lib/filelab
for unit in filelab-api filelab-worker; do
  if systemctl is-active --quiet "$unit"; then systemctl stop "$unit"; fi
done
# npm ci has already succeeded. Replace only this app's dependency tree.
if [[ -d /opt/filelab/node_modules ]]; then mv /opt/filelab/node_modules "$stage/previous-modules"; fi
cp -a "$stage/node_modules" /opt/filelab/
install -m 644 distribute.mjs store.mjs upload.mjs server.mjs worker.mjs process-job.mjs VERSION package*.json /opt/filelab/
install -m 644 public/* /opt/filelab/public/
install -m 644 public/* /var/www/filelab/
if [[ ! -f /opt/filelab/.variant-50 || ! -f /etc/filelab.env ]]; then
  if [[ -f /etc/filelab.env && ! -e /etc/filelab.env.pre-50 ]]; then cp -p /etc/filelab.env /etc/filelab.env.pre-50; fi
  install -m 600 deploy/filelab.env.example /etc/filelab.env
fi
touch /opt/filelab/.variant-50
if [[ -f /opt/filelab/.infrastructure-demo ]]; then unlink /opt/filelab/.infrastructure-demo; fi
install -m 644 deploy/*.service /etc/systemd/system/
install -m 644 deploy/filelab.nginx /etc/nginx/sites-available/filelab
if [[ -L /etc/nginx/sites-enabled/default ]]; then unlink /etc/nginx/sites-enabled/default; fi
ln -sfn /etc/nginx/sites-available/filelab /etc/nginx/sites-enabled/filelab
nginx -t
systemctl daemon-reload
systemctl enable --now filelab-api filelab-worker nginx
systemctl reload nginx
curl --retry 10 --retry-connrefused --retry-delay 1 -fsS http://127.0.0.1/api/health
echo
