---
title: Deployment
status: current
updated: 2026-12-22
---

# Deployment

> Where the viewer can run, and what each option needs.

## Options

| Option | Works today | Needs | Guide |
|--------|-------------|-------|-------|
| **Docker** | ✅ Yes | A host with Docker and outbound HTTPS | [Docker](docker.md) |
| **GitHub Pages** | ✅ Yes (osgeodev allows any origin since 2026-12-22) | Pages switched on | Below |
| **Any static host** | ✅ Yes | Upload `dist/` | Below |
| **Static host + reverse proxy** | ✅ Yes | A proxy rule like the Docker one, plus `config.json` | Below |

---

## GitHub Pages

The workflow `.github/workflows/pages.yml` runs on every push to `main` and on demand.

```
push to main → npm ci → npm test → (optional mirror) → npm run build → upload dist/ → deploy
```

### Step 1: Switch On Pages

In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

### Step 2: Deploy

Merge to `main`, or run **Deploy to GitHub Pages** from the Actions tab. The site appears at
`https://<owner>.github.io/<repo>/`.

### Step 3: Check Data Access

Open the site. The catalogue should say "read live from osgeodev.bgs.ac.uk". If it shows "Your
browser was not allowed to read data from osgeodev.bgs.ac.uk", the server's CORS header no longer
allows this site, or the network refused the request. See [Data Access](data-access.md).

### Optional Mirror

Set the repository variable `MIRROR_DATA=true` to copy the BGS data (~135 MB) into the site as a
fallback. Check the data licence first: the BGS models say "All rights reserved".

---

## Any Static Host

```bash
npm ci && npm run build
# upload dist/ to the host
```

The build uses relative paths, so it works at a domain root or under a sub-path.

---

## Static Host with Your Own Proxy

If you already run a web server, you can add the proxy yourself instead of using Docker:

1. Proxy `/<site>/__live/osgeodev.bgs.ac.uk/api/v1/buckets/<bucket>/objects/download` to
   `https://osgeodev.bgs.ac.uk/api/v1/buckets/<bucket>/objects/download`, GET only
2. Serve `config.json` next to `index.html` with `{"liveProxy":"__live/"}`

`docker/geo3d.conf.template` is a complete nginx example.
