# Running Nyabagam in Docker

Two commands. From this folder, in PowerShell or a terminal:

```powershell
docker compose up -d --build   # start it
docker compose down            # stop it
```

Then open <http://localhost:3000>.

`--build` is only needed the first time and after you change the code. Day to
day, `docker compose up -d` is enough and starts in a second or two.

## The rest of the commands

```powershell
docker compose logs -f         # watch what it is doing
docker compose restart         # restart without rebuilding
docker compose ps              # is it up, and is it healthy
docker compose down && docker compose up -d --build   # rebuild after a change
```

## Your writing is not in the image

Three folders are mounted into the container from this directory:

| Folder     | What is in it                                                  |
| ---------- | -------------------------------------------------------------- |
| `diary/`   | Every entry, as a plain text file. The only irreplaceable one.  |
| `profile/` | Your picture, people's pictures, the to-do list, wake-up log.   |
| `.data/`   | The SQLite index. Derived from `diary/`, safe to delete.        |

They are bind mounts to real folders rather than Docker-managed volumes on
purpose: you can open `diary/` in Notepad, back it up by copying the folder,
and read every entry on a machine that has never heard of Docker. Deleting the
image, or Docker itself, cannot touch any of it.

To back the whole diary up, copy `diary/` and `profile/` somewhere. That is the
backup — nothing else is needed.

## The model key

`docker compose` reads `.env.local`, the same file `npm run dev` uses, and
passes `GEMINI_API_KEY` to the container. The key is never copied into the
image: `.dockerignore` keeps `.env.local` out of the build entirely, so it
cannot be read back out of a layer with `docker history`.

Without a key the app runs normally and simply will not summarise.

## If port 3000 is busy

`npm run dev` uses 3000 too, so the two cannot run at once on the same port.
Move the container:

```powershell
$env:NYABAGAM_PORT=3100; docker compose up -d
```

Then it is on <http://localhost:3100>. The port inside the container is always
3000; only the outside changes.

## The time zone

A diary is dated in local time, and a container defaults to UTC — which in
India would file anything written after 5:30pm under tomorrow's date. The
compose file sets `TZ=Asia/Kolkata`. If you move, change it there or set `TZ`
in the environment before starting.

## Things worth knowing about the image

- **Node 24.** The app reads SQLite through `node:sqlite`, which is built into
  Node. There is no native module to compile and no build toolchain in the
  image.
- **The migrations are copied in explicitly.** They are read from disk at run
  time, by path, and `src/` is not part of a Next standalone build — without
  that one `COPY` the container starts and then cannot open its own database.
- **It does not run as root.** The three data folders are owned by the app's
  user; nothing else in the image is writable by it.
- **There is a health check.** `docker compose ps` says `healthy` once the
  server is actually answering, not merely once the process has started.

## Updating after you change the code

```powershell
docker compose up -d --build
```

The dependency install is cached, so a change to a component rebuilds in
seconds rather than reinstalling everything.
