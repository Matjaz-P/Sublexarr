FROM node:24.18.0-bookworm-slim AS ui
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.11-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HOME=/config \
    NO_UPDATE=true \
    OMP_THREAD_LIMIT=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 \
    TESSDATA_PREFIX=/usr/share/tesseract-ocr/5/tessdata
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates ffmpeg mediainfo unar tini tzdata tesseract-ocr-eng tesseract-ocr-slv \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -o 911 -g 911 -m 0750 /config
COPY requirements.txt ocr-requirements.txt ./
RUN python -m pip install --no-cache-dir --only-binary=:all: \
    "setuptools<81" -r requirements.txt -r ocr-requirements.txt \
    && python -c "import av, tesserocr; assert {'eng','slv'} <= set(tesserocr.get_languages()[1])"
COPY libs/ ./libs/
COPY custom_libs/ ./custom_libs/
COPY migrations/ ./migrations/
COPY bazarr/ ./bazarr/
COPY desktop/__init__.py desktop/library.py desktop/embedded.py desktop/organizer.py ./desktop/
COPY bazarr.py LICENSE SUBLEXARR_VERSION docker/entrypoint.py ./
COPY --from=ui /ui/build/ ./frontend/build/
# Checkouts created under umask 077 keep files private to the build user.
# Let the unprivileged runtime read the application while keeping it root-owned.
RUN chmod -R u=rwX,go=rX /app
LABEL org.opencontainers.image.title="Sublexarr" \
      org.opencontainers.image.source="https://github.com/Matjaz-P/Sublexarr" \
      org.opencontainers.image.licenses="GPL-3.0-only"
USER 911:911
EXPOSE 6767
STOPSIGNAL SIGINT
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 \
    CMD ["python", "-c", "import http.client; c=http.client.HTTPConnection('127.0.0.1',6767,timeout=3); c.request('GET','/'); assert c.getresponse().status in (200,302,401)"]
ENTRYPOINT ["/usr/bin/tini", "-g", "--", "python", "entrypoint.py"]
