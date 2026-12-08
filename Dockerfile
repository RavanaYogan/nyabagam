# Nyabagam, in a container.
#
# The rule this file is built around: NOTHING YOU WROTE IS IN THE IMAGE. The
# diary, the index and your pictures are volumes mounted at run time, so the
# image can be deleted and rebuilt at any moment and the only thing lost is
# the build. See the volumes in docker-compose.yml.
#
# Node 24 because the app reads SQLite through `node:sqlite`, which is built
# into Node itself - there is no native module to compile here, and no
# `better-sqlite3` toolchain to install.

# --- dependencies ------------------------------------------------------------
FROM node:24-alpine AS deps
WORKDIR /app

# Only the manifests, so this layer is cached until a dependency actually
# changes - editing a component does not reinstall anything.
COPY package.json package-lock.json ./
RUN npm ci

# --- build -------------------------------------------------------------------
FROM node:24-alpine AS build
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# The build renders pages, and rendering a page reaches the diary store and the
# index. Empty directories are enough for that to succeed on a machine that has
# never run the app - without them the build fails reading a folder that does
# not exist yet.
RUN mkdir -p diary .data profile

ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# --- run ---------------------------------------------------------------------
FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# A diary is dated in local time. In a container defaulting to UTC, everything
# written after 5:30pm here would be filed on tomorrow's date - so the zone is
# set explicitly and can be overridden in compose.
ENV TZ=Asia/Kolkata
RUN apk add --no-cache tzdata

# Not root. The volumes below are the only thing this process needs to write,
# and it should not be able to write anything else.
RUN addgroup --system --gid 1001 nyabagam \
 && adduser --system --uid 1001 --ingroup nyabagam nyabagam

# The standalone server, and the two folders it does not copy for itself.
COPY --from=build --chown=nyabagam:nyabagam /app/.next/standalone ./
COPY --from=build --chown=nyabagam:nyabagam /app/.next/static ./.next/static

# The migrations, on purpose and by hand.
#
# They are read from disk at run time, by path, from the working directory -
# not imported - so whether they reach the image depends on Next's file
# tracing having noticed a `readFileSync` behind two function calls. It does
# today; this copy is here so the container does not stop being able to open
# its own database on the day it stops noticing.
COPY --from=build --chown=nyabagam:nyabagam /app/src/db/migrations ./src/db/migrations

# There is no `public/` in this project. If one is ever added, it needs a line
# here too - the standalone server serves it, but does not copy it itself.

# The mount points, owned by the user that will write to them. Docker creates a
# missing bind-mount target as root, and a root-owned diary is a diary this
# process cannot write to.
RUN mkdir -p diary .data profile && chown -R nyabagam:nyabagam diary .data profile

USER nyabagam
EXPOSE 3000

# Answers on its own port rather than through an external probe: if the server
# has stopped serving, `docker ps` should say so.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
