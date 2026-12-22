FROM ghcr.io/astral-sh/uv:0.14.0-trixie-slim@sha256:0b87012c8205662b20c0bd21ac93d06455e7b1d44a2c9a07ff41c02c397ce7c8 AS build
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON=3.13.18 \
    UV_PYTHON_INSTALL_DIR=/python \
    UV_PYTHON_PREFERENCE=only-managed
# The application never uses pip, so it is left out of the final image.
RUN uv python install \
    && rm -rf /python/*/lib/python3.13/site-packages/pip* /python/*/lib/python3.13/ensurepip \
    && mkdir /data
WORKDIR /srv
COPY pyproject.toml uv.lock ./
# Set to "--extra ml" to include CPU-only PyTorch.
ARG UV_EXTRAS=""
RUN uv sync --locked --no-dev ${UV_EXTRAS}

# Contains the C and C++ runtime libraries only: no shell, pip or package manager.
FROM gcr.io/distroless/cc-debian13:nonroot@sha256:147226966a55b5d45e282d5c504872f2b0abcc2ef2a3a7eba44f8e175f872bdd
WORKDIR /srv
COPY --from=build /python /python
COPY --from=build /srv/.venv ./.venv
COPY --from=build --chown=65532:65532 /data /data
COPY app ./app
ENV PATH="/srv/.venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    VIBRIQ_DATABASE_URL=sqlite:////data/vibriq.db
USER 65532
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz', timeout=2)"]
CMD ["python", "-m", "uvicorn", "--factory", "app.main:create_app", "--host", "0.0.0.0", "--port", "8000"]
