---
title: Backlog
status: current
updated: 2026-12-20
---

# Backlog

> Future work, by priority.

## High Priority

### Data Access

- **CORS on osgeodev**: ask BGS to send `Access-Control-Allow-Origin: *` on GET responses, so the
  GitHub Pages build can read the models
- **Corrupt file**: report `144_Somerset/assets/alv.g3d` (all NUL bytes) to BGS

### Deployment

- **Switch on GitHub Pages** and merge the work branch into `main`
- **Publish the image**: build and push to GitHub Container Registry from Actions
- **CI check for Docker**: build the image on every pull request

---

## Medium Priority

### Vocabulary Lookup

- **Codes from the publisher**: use vocabulary codes from `project.json` if BGS adds them, instead of
  inferring them from file names
- **Review the 13 warned units**: confirm or correct the inferred codes with BGS

### Viewer

- **Share links**: put boreholes and section lines in the URL
- **Section labels**: optional unit labels inside the section panel
- **Mobile layout**: a narrower layout for phones

---

## Low Priority

- **More publishers**: add other Geo3D sources to `sources.json`
- **Other Geo3D variants**: support layer types other than `sgrid` / `text`
- **Offline cache**: a service worker for models already viewed
