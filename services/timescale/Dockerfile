FROM timescale/timescaledb:latest-pg15

# Build dependencies for the Lotus extension and pg_hint_plan.
# LLVM bitcode generation is disabled below, so clang/llvm are not required.
RUN apk add --no-cache build-base git

COPY lotus /lotus
RUN cd /lotus && make USE_PGXS=1 with_llvm=no install && cd / && \
    git clone --depth 1 https://github.com/ossc-db/pg_hint_plan --branch PG15 && \
    cd pg_hint_plan && make USE_PGXS=1 with_llvm=no install && \
    cd / && rm -rf /pg_hint_plan /lotus
