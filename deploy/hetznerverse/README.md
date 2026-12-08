# Hetznerverse deployment

This directory contains the Nginx site, systemd services, and Hetzner prefix updater used on hetzner.lol. The paths in `etc/` and `usr/` are relative to the server's filesystem root.

1. Prepare a standalone [Mastodon installation](https://docs.joinmastodon.org/admin/install/) at `/home/mastodon/live` with Ruby, Node.js, PostgreSQL, Redis, and TLS certificates for the instance.
2. Create your own `.env.production` using [the upstream sample](../../.env.production.sample), then apply the public instance settings in [instance.env.example](instance.env.example). Adjust host paths and resource settings for your server.
3. Install the Ruby and JavaScript dependencies as described in the installation guide, run database migrations, and build the production assets with `RAILS_ENV=production bundle exec rails assets:precompile`.
4. Install the static Brotli module for your Nginx package (`libnginx-mod-http-brotli-static` on Debian). The site uses it to serve precompressed frontend assets from `/packs/`, with gzip still available. Install the files in [etc/nginx](etc/nginx), [etc/systemd/system](etc/systemd/system), and [usr/local/sbin](usr/local/sbin) to their corresponding paths. Make the updater executable and enable the Mastodon Nginx site. Load the systemd units with `systemctl daemon-reload`.
5. Validate Nginx with `nginx -t`, start the Mastodon services, and enable `hetzner-signup-prefixes.timer`. It refreshes the included IPv4 and IPv6 prefixes daily using RIPE RIS. Signups and incoming ActivityPub requests use the same list. Outgoing ActivityPub uses Mastodon’s normal connection rules.

The ActivityPub and signup controllers trust the internal allowlist decision set by Nginx. Keep the Mastodon backend on loopback and have Nginx overwrite the decision header. For deployments behind another proxy, configure trusted client IP handling before using the rules.

Generate your own signing keys, application secrets and credentials. Instance data and user uploads are stored separately from this source snapshot.
