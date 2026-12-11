# Fintra

Fintra is a Next.js frontend for Dyva Fin. The browser connects directly to the backend API.

## Local development

Requirements: Bun 1.3.4.

```sh
bun install --frozen-lockfile
cp .env.example .env
bun run dev
```

Set `NEXT_PUBLIC_API_BASE_URL` in `.env` to the backend API base URL. The default points to the production API; for local backend development, use `http://localhost:8080/api/v1`.

## Deploy to a VPS with Docker Compose

The backend deployment already runs Caddy on ports 80/443. Fintra joins the backend's private Docker network and does not publish a host port or start another proxy. Caddy routes `dyvafintrack.my.id` to the `fintra:3000` network alias.

### Prepare DNS and backend

1. Point an **A** record for `dyvafintrack.my.id` at the VPS public IPv4 address. Add an AAAA record only if IPv6 is configured and allowed through the VPS/provider firewall.
2. Ensure the backend Compose deployment is running and its Caddy container is attached to its project network. The default network name used here is `dyva-fin-be_dyva-fin-net`; if your backend Compose project uses a different name, set `BACKEND_DOCKER_NETWORK` in Fintra's `.env` to the actual network name. You can find it with `docker network ls` or inspect the backend Caddy container's networks.
3. Add this site to the backend deployment's `Caddyfile`:

   ```caddy
   dyvafintrack.my.id {
       reverse_proxy fintra:3000
   }
   ```

4. In the backend `.env`, set `CORS_ALLOWED_ORIGINS=https://dyvafintrack.my.id`, then restart the backend Caddy service after updating its Caddyfile:

   ```sh
   docker compose restart caddy
   ```

### Deploy Fintra

Clone Fintra on the VPS and create its private environment file:

```sh
sudo mkdir -p /opt/fintra
sudo chown "$USER":"$USER" /opt/fintra
git clone https://github.com/F1rz-L/Fintra.git /opt/fintra
cd /opt/fintra
cp .env.example .env
chmod 600 .env
```

Edit `.env` if needed:

- `NEXT_PUBLIC_API_BASE_URL` must be the browser-accessible backend URL, including `/api/v1`. It defaults to `https://api.dyvafintrack.my.id/api/v1`.
- `BACKEND_DOCKER_NETWORK` must match the Docker network used by the backend Caddy container. It defaults to `dyva-fin-be_dyva-fin-net`.

Build and start the frontend:

```sh
docker compose config -q
docker compose up -d --build
docker compose ps
```

Allow inbound TCP ports 80 and 443 in the VPS and provider firewalls. Do not expose port 3000; only the backend Caddy container should reach Fintra on the private Docker network. Once DNS resolves and Caddy can reach the container, verify `https://dyvafintrack.my.id`.

### Update

```sh
cd /opt/fintra
git pull
docker compose up -d --build
docker compose ps
```

`NEXT_PUBLIC_API_BASE_URL` is embedded into the browser bundle at build time, so rebuild the image after changing it. The frontend is stateless and has no persistent volume.
