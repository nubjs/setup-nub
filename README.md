# setup-nub

Install the [nub](https://github.com/nubjs/nub) CLI on a GitHub Actions runner. A **drop-in replacement for [`actions/setup-node`](https://github.com/actions/setup-node)** — swap the `uses:` line and your existing workflow keeps working.

```yaml
- uses: actions/checkout@v4   # must run before setup-nub — it reads the project's pin files
- uses: nubjs/setup-nub@v0
- run: nub install
- run: nub run build
```

That's the whole story for most projects: setup-nub puts `nub` on PATH, **provisions the right Node and fronts its bin dir on the global PATH** (so bare `node`/`npm`/`npx`/`corepack` in later steps resolve to that version, exactly like setup-node), **caches nub's store across runs by default**, and reads a standard `.npmrc` for registry auth. The Node version is resolved from the project's pin (`.node-version` / `.nvmrc` / `package.json`) by default, or from an explicit `node-version` input.

The action installs `nub` from the release archive for the runner's platform, verified against the release's sha256 sidecar by Nub's own installer, into the runner tool cache. That takes about one second on a hosted runner. If the archive path fails, it falls back to `npm install -g @nubjs/nub`.

Because the eager provision reads the project's pin files off disk, **`actions/checkout` must run before `setup-nub`.** With no inputs and no pin declared, the action provisions nothing and nub falls back to provisioning lazily at runtime — it never fails on a missing pin.

## Drop-in from setup-node

`setup-nub` accepts every `actions/setup-node` input and never errors on a recognized one. Migrate by changing one line:

```yaml
# before
- uses: actions/setup-node@v4
  with:
    node-version: 20
    cache: npm
    registry-url: https://registry.npmjs.org

# after
- uses: nubjs/setup-nub@v0
  with:
    node-version: 20          # PATH node and later `nub` both use 20
    cache: npm                # accepted; caching is on by default regardless of value
    registry-url: https://registry.npmjs.org
```

Like setup-node, **caching is on by default** — `cache: npm` (or `yarn`/`pnpm`/`bun`) keeps working but is no longer required to get a warm store. Disable with `package-manager-cache: false`.

## Beside setup-node

`setup-nub` also runs after `actions/setup-node` in a workflow that keeps it. The install line is what changes:

```yaml
- uses: actions/setup-node@v4
  with:
    node-version: 22
- uses: nubjs/setup-nub@v0
  with:
    provision-node: false     # setup-node's Node stays on PATH
- run: nub install --frozen-lockfile   # was: npm ci
- run: npm test                        # the real npm, as before
```

`nub install --frozen-lockfile` reads the existing `package-lock.json` (or `pnpm-lock.yaml`, `yarn.lock`, `bun.lock`) unchanged. `provision-node: false` leaves the Node that setup-node put on PATH in place; without it setup-nub fronts the project's own pin, which a matrix job does not want. Drop `cache: npm` from setup-node — it restores npm's tarball cache, which Nub does not read, and setup-nub caches Nub's store by default.

## Node on the global PATH

Like `actions/setup-node`, setup-nub provisions a Node toolchain and **adds its bin dir to the global `PATH`**, so bare `node`/`npm`/`npx`/`corepack` in subsequent steps resolve to that version — a swap from `actions/setup-node@v4` to `nubjs/setup-nub@v0` leaves later steps that call bare `node`/`npm` behaving the same. The provisioned bin holds the real Node binaries (no nub-branded shim is fronted), and it is placed ahead of `nub`'s own bin so real `npm`/`npx` win. It is always nub's cached copy, even when the runner's preinstalled Node already satisfies the version, so `npm install -g` writes to a directory the job owns. An explicit `node-version` / `node-version-file` also exports `NODE_EXECUTABLE` so later `nub` / `nub run` use that same binary, instead of re-resolving the project's pin.

Which version is fronted:

- **With an explicit `node-version` / `node-version-file`** — that version is authoritative for the rest of the job (matching setup-node): it is provisioned, its bin dir is fronted on PATH, and `NODE_EXECUTABLE` is exported so later `nub` / `nub run` use the same binary without rewriting pin files on disk.
- **With no input (the common case)** — the project's own pinned Node is resolved (`devEngines.runtime` → `.node-version` → `.nvmrc` → `engines.node`), provisioned up front so later steps don't pay a lazy download, and its bin dir is fronted. Later `nub` invocations keep following the project's pin.
- **No pin and no input** — nothing is provisioned and nothing is fronted (no error); the runner's preinstalled Node stays on PATH and nub provisions lazily at runtime.

Turborepo strips `NODE_EXECUTABLE` in its default strict env mode. Without it, tasks running under Nub use the project's pinned Node instead of `node-version`; pass it through in `turbo.json`:

```json
{
  "globalEnv": ["NODE_EXECUTABLE"]
}
```

## Inputs

| Input | Default | Behavior |
|---|---|---|
| `nub-version` | project's pin, else `latest` | Nub version for the whole job: any version, range, or tag npm understands, such as `0.11.6`, `^0.11`, or `latest`. Overrides the project's pin, an exact version in `packageManager` such as `nub@0.11.6`. Ranges there don't count, and `devEngines.packageManager` isn't read. |
| `node-version` | — | Provision this Node, front its bin dir on the global PATH, and bind later `nub` invocations to it via `NODE_EXECUTABLE` (no pin-file rewrite). |
| `node-version-file` | — | Read a Node version from this file (`.node-version`, `.nvmrc`, `.tool-versions`, `package.json`), provision it, front it on PATH, and bind later `nub` invocations to it. Fails if the file does not exist. |
| `cache` | auto | Explicitly enable/disable caching of nub's global store and provisioned Node toolchains. A **boolean**; a setup-node PM name (`npm`/`yarn`/`pnpm`/`bun`) is also accepted and treated as truthy. Leave **unset** to auto-enable when the project looks installable (mirrors setup-node). |
| `package-manager-cache` | `true` | Set to `false` to disable the automatic caching. Mirrors setup-node's input of the same name. An explicit `cache` value still wins. |
| `cache-dependency-path` | auto-detect | Lockfile path(s) whose hash keys the cache. Globs / newline-delimited lists. |
| `cache-key-prefix` | — | Prefix injected into the cache key, to scope or bust caches independently of the lockfile. |
| `working-directory` | checkout root | Directory to resolve the project's Node pin, Nub pin, and lockfile from. For monorepos where `package.json`/`.node-version` live in a subdirectory. |
| `registry-url` | — | Registry to set up for auth. Writes a temporary user-level `.npmrc` (via `NPM_CONFIG_USERCONFIG`) and wires auth to `env.NODE_AUTH_TOKEN`. |
| `scope` | repo owner | Scope for a scoped registry. Falls back to the repo owner for GitHub Packages. |
| `always-auth` | `false` | Write `always-auth=true` into the `.npmrc`. |
| `provision-node` | `true` | Set to `false` to leave Node alone: no eager provision, nothing fronted on PATH, `node-version` output empty. For a job where `actions/setup-node` already put the wanted Node on PATH; `nub` still resolves the project's pin at its own invocation. |
| `shim` | `false` | Run `nub pm shim` after installing and put its directory first on PATH: `npm`/`npx`/`pnpm`/`pnpx`/`yarn`/`yarnpkg` in later steps run the package manager the project pins, provisioned on demand. |

Accepted for setup-node compatibility but **ignored** (never errors): `check-latest`, `architecture`, `mirror`, `mirror-token`, `token`.

> The `version` input is a **deprecated** alias for `nub-version`, kept for one minor. It emits a warning; use `nub-version`.

## Package-manager shims

With `shim: true`, the action runs `nub pm shim` and puts the shim directory first on PATH. In a project that pins a package manager (`packageManager` or `devEngines.packageManager`), `npm`, `pnpm`, and `yarn` in later steps run that pinned version, provisioned on demand, the same job corepack does. In an unpinned project they fall through to the runner's own tool. The shims do not route those commands into Nub's own installer; use `nub install` for that. An explicit `node-version` / `node-version-file` still applies: those later steps inherit `NODE_EXECUTABLE`, so a shimmed `pnpm`/`npm`/`yarn` runs on the requested Node.

```yaml
- uses: nubjs/setup-nub@v0
  with:
    shim: true
- run: pnpm install --frozen-lockfile   # the version package.json#packageManager pins
```

## Outputs

| Output | Description |
|---|---|
| `nub-version` | The installed nub version (bare `v<semver>`). |
| `node-version` | The Node version this action provisioned (the explicit input, or the project's pin). Empty when nothing was provisioned. |
| `cache-hit` | Whether an exact cache match was restored — `true` on an exact key hit, `false` on a `restore-keys` partial hit, empty on a full miss (e.g. the first run), mirroring `actions/cache`. |
| `caching-enabled` | Whether caching is active for this run (`true`/`false`), reflecting the resolved `cache`/`package-manager-cache`/auto-detect decision — independent of whether a cache was hit. |

## Caching

**Caching is on by default**, mirroring `actions/setup-node`. It auto-enables when the project looks installable — a lockfile (`nub.lock`, `pnpm-lock.yaml`, `package-lock.json`/`npm-shrinkwrap.json`, `bun.lock`/`bun.lockb`, `yarn.lock`) is present, or `package.json` declares a `packageManager` or `devEngines` field. The action caches nub's durable, cross-run directories:

- the global content-addressed store (resolved from `nub store path` — the big win)
- the provisioned Node toolchain dir (`<cache>/node`)
- package metadata and the builds of native packages (resolved from `nub cache path`)

The cache key is `nub-<os>-<arch>-<prefix>-<hash(node-pin)>-<hash(lockfile)>-<number>` with a `restore-keys` ladder so a fresh lockfile still gets a warm store, and each Node version has a cache of its own, whether it comes from the project or from `node-version`. The number comes from Nub and goes up when Nub has to build your dependencies again. `cache-key-prefix` injects the `<prefix>` segment for scoping or busting caches independently of the lockfile.

To **disable** caching, set `package-manager-cache: false` (or `cache: false`). An explicit `cache` value always wins over the auto-detection.

Turn caching off in jobs that publish packages or hold credentials, since the cache includes packages and the Node binary:

```yaml
- uses: nubjs/setup-nub@v0
  with:
    package-manager-cache: false
```

For finer control over cache access, GitHub Actions also supports [`cache-mode`](https://github.blog/changelog/2026-09-10-control-github-actions-cache-access-with-cache-mode/) (and caches are read-only for [untrusted triggers on the default branch](https://github.blog/changelog/2026-06-26-read-only-actions-cache-for-untrusted-triggers/)).

## Registry auth

Setting `registry-url` writes a temporary `.npmrc` at `$RUNNER_TEMP/.npmrc` (keeping existing lines there, as `actions/setup-node` does; only the line order differs) and points npm at it via `NPM_CONFIG_USERCONFIG`:

```ini
@scope:registry=https://npm.pkg.github.com/
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

Set the token the same way you would for setup-node:

```yaml
- uses: nubjs/setup-nub@v0
  with:
    registry-url: https://npm.pkg.github.com
    scope: "@my-org"
- run: nub install
  env:
    NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

## Versioning

- `nubjs/setup-nub@v0` — floating tag, gets fixes (recommended).
- `nubjs/setup-nub@v0.1.0` — pinned to a specific release.

## License

MIT
