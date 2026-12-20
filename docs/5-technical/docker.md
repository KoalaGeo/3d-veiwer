---
title: Docker
status: current
updated: 2026-12-20
---

# Docker

> Run the viewer with nginx, a same-origin proxy for the BGS model store, and a cache.

## Overview

The image serves the built site and proxies osgeodev on the same origin. Browsers then read the
models from the viewer's own address, so osgeodev's CORS policy does not matter. This is the way to
run the viewer for users today.

```
┌──────────────┐      ┌─────────────────────────────────────────┐      ┌──────────────────────┐
│   Browser    │ ───▶ │  geo3d-model-viewer (nginx, port 8080)  │ ───▶ │  osgeodev.bgs.ac.uk  │
│              │      │  /            static site (dist/)       │      │  model store (MinIO) │
│              │      │  /config.json {"liveProxy":"__live/"}   │      └──────────────────────┘
│              │      │  /__live/…    proxy + cache (volume)    │
│              │ ───▶ │                                         │      ┌──────────────────────┐
│              │ ─────┼─────────── vocabulary lookups ──────────┼────▶ │  data.bgs.ac.uk      │
└──────────────┘      └─────────────────────────────────────────┘      └──────────────────────┘
```

---

## Quick Start

```bash
docker compose up -d
```

Open http://localhost:8080. The first build takes a minute or two; it installs dependencies, runs
the tests and builds the site.

| Command | What it does |
|---------|--------------|
| `docker compose up -d` | Build (if needed) and start |
| `docker compose up -d --build` | Rebuild after changing the code |
| `docker compose logs -f viewer` | Follow the access log (shows cache hits) |
| `docker compose down` | Stop (the cache volume stays) |
| `docker compose down -v` | Stop and delete the cache volume |
| `docker compose --profile dev up dev` | Dev server with live reload on port 5173 |

Without Compose:

```bash
docker build -t geo3d-model-viewer .
docker run -d -p 8080:8080 --read-only --tmpfs /tmp \
  -v geo3d-cache:/var/cache/nginx geo3d-model-viewer
```

---

## Settings

Copy `.env.example` to `.env` and change what you need. The defaults work without a `.env` file.

| Variable | Default | Description |
|----------|---------|-------------|
| `GEO3D_PORT` | `8080` | Host port |
| `GEO3D_LIVE_PROXY` | `on` | `off` makes the browser fetch osgeodev directly (only works once osgeodev allows CORS) |
| `GEO3D_CACHE` | `on` | Keep proxied files in the `geo3d-cache` volume |
| `GEO3D_CACHE_TTL` | `1h` | How long a cached file is used before it is fetched again |
| `GEO3D_CACHE_MAX_SIZE` | `2g` | Largest the cache may grow; the whole BGS set is about 135 MB |
| `GEO3D_OSGEODEV_UPSTREAM` | `https://osgeodev.bgs.ac.uk` | Where the proxy sends requests |
| `MIRROR_DATA` | `false` | Build-time: copy the data into the image |

The container stops at start-up, with a message, if a value has the wrong form.

---

## The Proxy

The proxy is deliberately narrow:

| Rule | Detail |
|------|--------|
| One upstream | Only `/__live/osgeodev.bgs.ac.uk/…` is proxied |
| One endpoint | Only `/api/v1/buckets/<bucket>/objects/download` |
| Read-only | GET and HEAD; anything else gets 403 |
| No cookies | Request cookies, Origin and Referer are dropped; upstream `Set-Cookie` is hidden |
| Verified TLS | The upstream certificate is checked against the system CA bundle |
| DNS at request time | A `resolver` is used, so the container starts even if osgeodev is unreachable |

### Caching

| Behaviour | Detail |
|-----------|--------|
| Fresh for | `GEO3D_CACHE_TTL` (default 1 hour) |
| Stale use | If osgeodev fails or times out, a cached copy is served |
| Kept for | Up to 7 days without use, within `GEO3D_CACHE_MAX_SIZE` |
| One fetch at a time | Parallel requests for the same file wait for one upstream fetch |
| Header | `X-Cache-Status: MISS`, `HIT`, `STALE`, … |
| Compression | Files are stored gzipped; `mgr.g3d` is 248 KB on the wire instead of 769 KB |

> **Note:** The cache stores BGS data on your server. Set `GEO3D_CACHE=off` if your use of the data
> does not allow that.

---

## Security

| Measure | Detail |
|---------|--------|
| Non-root | nginx runs as user `nginx` (uid 101) on port 8080 |
| Read-only root | Config is rendered into `/tmp`; Compose sets `read_only: true` |
| No capabilities | Compose drops all capabilities and sets `no-new-privileges` |
| Headers | CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` |
| Caching | `index.html`, `sources.json` and `config.json` are `no-cache`; hashed assets are immutable |
| Health | `GET /healthz` returns `ok`; the image has a `HEALTHCHECK` |

The Content-Security-Policy allows scripts only from the viewer's own origin, and `connect-src`
allows any `https:` host so other publishers and data.bgs.ac.uk keep working.

---

## Files

| File | Purpose |
|------|---------|
| `Dockerfile` | Build stage (`npm ci`, `npm test`, optional mirror, `npm run build`) and nginx stage |
| `compose.yaml` | `viewer` service and the `dev` profile |
| `.env.example` | All settings with their defaults |
| `.dockerignore` | Keeps `node_modules`, `dist`, docs and git data out of the build |
| `docker/nginx.conf` | Main nginx config for a non-root user |
| `docker/geo3d.conf.template` | Site, headers, proxy and cache; rendered at start-up |
| `docker/headers.conf` | Security headers, included in every location |
| `docker/05-geo3d.envsh` | Checks settings and derives template values at start-up |

---

## Running Behind Another Proxy

The image serves the site at `/`. To publish it under a sub-path, strip the prefix in your
front proxy and forward to port 8080. The page uses relative paths, including the `__live/` prefix
from `config.json`, so it works under a sub-path once the prefix is stripped.

```nginx
location /geo3d/ {
  proxy_pass http://viewer:8080/;
}
```

---

## Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| Container exits at once | A setting has the wrong form | `docker compose logs viewer` shows which |
| Models fail with 502 | The container cannot reach osgeodev | Check outbound HTTPS and DNS from the host |
| Models fail with 404 from `/__live/` | `GEO3D_LIVE_PROXY=off` | Turn it on, or wait for osgeodev to allow CORS |
| Old data after BGS updates a model | Cached copy still fresh | Wait for `GEO3D_CACHE_TTL`, or `docker compose down -v` |
