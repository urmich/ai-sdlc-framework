#!/bin/bash
/usr/sbin/sshd
redis-server --bind 0.0.0.0 --protected-mode no --dir /var/lib/redis --save 60 1 --daemonize yes >/dev/null
for i in 1 2 3 4 5; do redis-cli ping >/dev/null 2>&1 && break; sleep 1; done
[ "$(redis-cli scard formulas)" = 0 ] && redis-cli < /opt/dev/seed.txt >/dev/null
[ -e /srv/calculator/index.html ] || { echo '<!doctype html><title>DEV</title><p>No calculator yet.' > /srv/calculator/index.html; chown deploy:deploy /srv/calculator/index.html; }
exec apachectl -D FOREGROUND
