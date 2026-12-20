// Bundle the server (and the shared package) into one JavaScript file that plain Node can run:
// no TypeScript, no tsx, and no node_modules needed at runtime. Used by the Docker image.
import { build } from "esbuild";

await build({
  entryPoints: ["src/index.ts"],
  outfile: "dist/server.mjs",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  sourcemap: true,
  // pg can optionally load a native driver; we don't use it.
  external: ["pg-native"],
  // Some dependencies are CommonJS and call require(); give ES-module output a working require.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: "info",
});
