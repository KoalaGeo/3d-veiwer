---
title: Data Access
status: current
updated: 2026-12-22
---

# Data Access

> How the browser reads the BGS model store, and what to do if a publisher blocks it.

## Current State

Since 2026-12-22 `osgeodev.bgs.ac.uk` answers every request with:

```
Access-Control-Allow-Origin: *
```

Browsers therefore let any site read the data, including this viewer on GitHub Pages. Before that
date the header was `https://geo3d.pgi.gov.pl`, so only the PGI site could read it.

Checked on 2026-12-22: the production build, served from another origin with no proxy, loaded all
8 models (178 layers, 187 requests) directly from osgeodev with no CORS errors.

---

## If a Publisher Blocks the Viewer

Another publisher, or a later change on osgeodev, may not allow this site. The publisher's server
then needs one of these on GET responses:

| Option | Header | Notes |
|--------|--------|-------|
| Allow everyone | `Access-Control-Allow-Origin: *` | Simplest; no cookies are needed for public data |
| Allow-list | Echo the request's `Origin` when it is on a list, plus `Vary: Origin` | More control; needs upkeep |

Nothing in the viewer needs to change after that.

---

## Proxies and Mirror (Optional)

| Workaround | Where | How it works |
|------------|-------|--------------|
| **Docker image** | Any server | nginx proxies osgeodev on the same origin; see [Docker](docker.md) |
| **Dev server** | Your machine | `npm run dev` proxies osgeodev at `/__live/` |
| **Your own proxy** | Your web server | Proxy rule plus `config.json`; see [Deployment](deployment.md) |
| **Mirror** | Any static host | Copy of the data in the site, used only if live loading fails |

### How the Page Chooses

```
config.json says liveProxy = "__live/"   →  fetch /__live/osgeodev.bgs.ac.uk/…
running under npm run dev                →  fetch /__live/osgeodev.bgs.ac.uk/…
otherwise                                →  fetch https://osgeodev.bgs.ac.uk/… directly
live fails and the source has a mirror   →  fetch the mirror
```

Only hosts in `PROXIED_HOSTS` (`src/data/catalogue.js`) use the proxy. The BGS vocabulary server,
data.bgs.ac.uk, allows any origin, so the page always calls it directly.

---

## Licences

| Data | Terms |
|------|-------|
| BGS 3D models | "© UKRI British Geological Survey. All rights reserved" (from the model descriptions) |
| BGS vocabularies | [BGS TDM policy](https://data.bgs.ac.uk/licences/tdm-policy.json) |
| Basemap | © OpenStreetMap contributors |

The mirror and the Docker cache both store a copy of BGS data. The mirror is off by default; the
cache can be switched off with `GEO3D_CACHE=off`.

---

## Error Messages

| Kind | Message | Meaning |
|------|---------|---------|
| `blocked` | "Your browser was not allowed to read data from …" | CORS, or the network refused the request |
| `http` | "The data server returned an error (…)" | The server answered with an error status |
| `parse` | "The data could not be read" | The file is not valid JSON, or is empty |
