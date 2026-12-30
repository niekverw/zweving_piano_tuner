# Built from the repository root (see compose.yaml).  .dockerignore is an allowlist: only source files get in,
# never .env, recordings or data.

# The Node version is written in .nvmrc only: run.sh passes it as NODE_VERSION (see compose.yaml).
ARG NODE_VERSION=set-by-run.sh

# ---- backend (also the image of the `tools` service) ----------------------------------------------------------
FROM python:3.12-slim AS backend
WORKDIR /app/backend
COPY backend/requirements.lock ./
RUN pip install --no-cache-dir --no-deps -r requirements.lock && pip check
# The app runs as uid 1000 and cannot write next to the installed code: numba's cache=True needs a writable place.
ENV HOME=/tmp NUMBA_CACHE_DIR=/tmp/numba_cache
# Compile what librosa compiles on first use, here, once.  Without it every new container does it again, and the test
# workers all at the same time (a minute and more, and one of them has crashed on the half-written cache).
USER 1000:1000
RUN python -c "import librosa, numpy as np; y = np.random.default_rng(0).standard_normal(48000); \
    librosa.onset.onset_detect(y=y, sr=44100, hop_length=512, backtrack=True); \
    librosa.pyin(y, sr=44100, fmin=50, fmax=200, frame_length=4096); librosa.resample(y, orig_sr=48000, target_sr=44100); \
    librosa.feature.rms(y=y); librosa.feature.spectral_centroid(y=y, sr=44100)"
USER root
RUN cp -r /tmp/numba_cache /app/numba_seed   # /tmp is an empty tmpfs when the app runs (compose.yaml)
COPY backend/app app
COPY backend/engine engine
COPY backend/profiles profiles
RUN python -m compileall -q app engine
# The image has no git.  run.sh passes what engine.settings.engine_version() would otherwise ask git for.
ARG ENGINE_VERSION=""
ENV ENGINE_VERSION=$ENGINE_VERSION
USER 1000:1000
# Listens on the container's private networks only; nginx is what the outside talks to.
CMD ["sh", "-c", "cp -r /app/numba_seed $NUMBA_CACHE_DIR && exec uvicorn app.main:app --host 0.0.0.0 --port 8012 --no-server-header --proxy-headers --forwarded-allow-ips='*'"]

# ---- frontend build -------------------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS frontend
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./
# `tsc` also checks the tests, which import the golden fixtures
COPY shared/golden /src/shared/golden
COPY docs/images/tune.png /src/docs/images/
COPY docs/literature/data /src/docs/literature/data
RUN npm run build
COPY docker/csp.mjs /src/csp.mjs
RUN node /src/csp.mjs dist/index.html /src/csp.conf

# ---- web ------------------------------------------------------------------------------------------------------
# A fixed version, like db in compose.yaml.  Raise it when https://nginx.org/en/security_advisories.html says so.
FROM nginx:1.30.9-alpine@sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce AS web
COPY docker/nginx.conf docker/headers.conf docker/door.conf /etc/nginx/
COPY --from=frontend /src/csp.conf /etc/nginx/csp.conf
COPY --from=frontend /src/frontend/dist /usr/share/nginx/html
