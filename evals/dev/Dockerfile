# The practice DEV server of the eval `saved-formula`: SSH, a database with three formulas, and a web server.
FROM node:24-bookworm
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends openssh-server redis-server apache2 rsync >/dev/null && rm -rf /var/lib/apt/lists/*
RUN useradd -m -s /bin/bash deploy && install -d -o deploy -g deploy /srv/calculator /home/deploy/.ssh && mkdir -p /run/sshd
COPY site.conf /etc/apache2/sites-available/000-default.conf
COPY start.sh seed.txt /opt/dev/
RUN echo "Listen 8081" > /etc/apache2/ports.conf && echo "ServerName dev" >> /etc/apache2/apache2.conf
CMD ["bash", "/opt/dev/start.sh"]
