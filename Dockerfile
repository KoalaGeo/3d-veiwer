# Geo3D Model Explorer: static site served by nginx, with a same-origin proxy for the BGS
# model store so browsers are not blocked by its CORS policy.
# Docs: docs/5-technical/docker.md

# ---- build: install, test and bundle the static site ------------------------------------------
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm test

# Optional copy of the BGS data inside the image (off by default: check the data licence first).
ARG MIRROR_DATA=false
RUN if [ "$MIRROR_DATA" = "true" ]; then npm run mirror; fi

RUN npm run build

# ---- runtime: unprivileged nginx ----------------------------------------------------------------
FROM nginx:1.28-alpine

LABEL org.opencontainers.image.title="Geo3D Model Explorer" \
      org.opencontainers.image.description="3D geological model viewer with virtual boreholes and cross-sections" \
      org.opencontainers.image.source="https://github.com/KoalaGeo/3d-veiwer"

# Templates are rendered into /tmp at start-up, so the root filesystem can be read-only.
ENV NGINX_ENVSUBST_OUTPUT_DIR=/tmp/nginx/conf.d \
    NGINX_ENVSUBST_FILTER="^(GEO3D_|NGINX_LOCAL_RESOLVERS$)" \
    NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 \
    GEO3D_LIVE_PROXY=on \
    GEO3D_CACHE=on \
    GEO3D_CACHE_TTL=1h \
    GEO3D_CACHE_MAX_SIZE=2g \
    GEO3D_OSGEODEV_UPSTREAM=https://osgeodev.bgs.ac.uk

COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY docker/headers.conf /etc/nginx/snippets/headers.conf
COPY docker/geo3d.conf.template /etc/nginx/templates/geo3d.conf.template
COPY docker/05-geo3d.envsh /docker-entrypoint.d/05-geo3d.envsh
COPY --from=build /app/dist /usr/share/nginx/html

# Strip Windows line endings (CRLF) in case the repository was checked out on Windows:
# the start-up script fails on them.
RUN sed -i 's/\r$//' /docker-entrypoint.d/05-geo3d.envsh /etc/nginx/templates/geo3d.conf.template \
      /etc/nginx/nginx.conf /etc/nginx/snippets/headers.conf \
 && rm -f /etc/nginx/conf.d/default.conf \
 && chmod 755 /docker-entrypoint.d/05-geo3d.envsh \
 && mkdir -p /var/cache/nginx/geo3d \
 && chown -R nginx:nginx /var/cache/nginx

USER nginx
EXPOSE 8080
VOLUME ["/var/cache/nginx"]

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
