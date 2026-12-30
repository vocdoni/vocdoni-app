import react from '@vitejs/plugin-react'
import { ssr } from 'vike/plugin'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import svgr from 'vite-plugin-svgr'
import tsconfigPaths from 'vite-tsconfig-paths'

// The stress theme is aliased over `~theme/system` by scripts/ui-snapshot only; a build that resolved it would ship
// the stress palette, so `vite build` refuses it. The snapshot's own --build run sets UI_SNAPSHOT_TEST_THEME, since
// it serves that build locally and never ships it.
const noTestThemes = (): Plugin => ({
  name: 'no-test-themes-in-build',
  apply: 'build',
  load(id) {
    if (process.env.UI_SNAPSHOT_TEST_THEME === '1') return
    if (id.includes('/src/theme/test-themes/')) this.error(`test theme in a production build: ${id}`)
  },
})

// scripts/posthog-sourcemaps.sh adds chunk ids to the built files after they are named. Hashing that in gives them other
// URLs than a build without ids, whose copies browsers and the CDN cache as immutable (server/static-cache.mjs).
const posthogChunkIds = (): Plugin => ({
  name: 'posthog-chunk-ids',
  apply: 'build',
  augmentChunkHash: () => (process.env.POSTHOG_CHUNK_IDS === '1' ? 'posthog-chunk-ids' : undefined),
})

// https://vitejs.dev/config/
//
// Public runtime env (SAAS_URL, …) is NO LONGER baked into the bundle here. It is
// resolved on the server from process.env (see src/app-env-build.ts), stored on
// Vike's globalContext in src/pages/+onCreateGlobalContext.server.ts, and forwarded
// to the client via `passToClient: ['appEnv']` (src/pages/+config.ts). This keeps a
// single Docker image configurable at runtime with `docker run -e ...` instead of
// freezing values at build time.
const viteconfig = ({ mode }: { mode: string }) => {
  // load env variables from .env files
  process.env = { ...process.env, ...loadEnv(mode, process.cwd(), '') }

  const outDir = process.env.BUILD_PATH
  const base = process.env.BASE_URL || '/'

  return defineConfig({
    base,
    resolve: {
      // The integrator-sdk packages (@vocdoni/api-*, @vocdoni/react-providers) are
      // consumed via pnpm `link:`, so their symlinked node_modules would otherwise
      // resolve their own React (19) instead of the app's (18), triggering the classic
      // "invalid hook call" duplicate-React error. Force a single React/react-dom copy.
      // Same for @tanstack/react-query: the SDK providers' useQuery must observe the
      // app's QueryClient context — a second module instance would mean a separate
      // (empty) cache and "No QueryClient set" errors, exactly what peerDependencies
      // guarantee for the published packages.
      dedupe: ['react', 'react-dom', '@tanstack/react-query'],
    },
    // Expose the dev server on the local network (equivalent to `--host`).
    // It is set here rather than on the CLI because Vike intercepts the vite
    // command and its parser rejects unknown flags like `--host`/`--port`.
    server: {
      host: true,
    },
    build: {
      outDir,
      // 'hidden' writes .map files without the sourceMappingURL comment; the
      // Docker build uploads them to PostHog and deletes them (scripts/posthog-sourcemaps.sh).
      sourcemap: 'hidden',
    },
    plugins: [noTestThemes(), posthogChunkIds(), ssr(), tsconfigPaths(), react(), svgr()],
  })
}

export default viteconfig
