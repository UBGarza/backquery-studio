// Replaced at build time with the values from ../build-info.ts (see vite.config.ts).
declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;

/** The app's version, from the root package.json. */
export const APP_VERSION = __APP_VERSION__;

/** The short git commit the app was built from, or "" if it wasn't known at build time. */
export const APP_COMMIT = __APP_COMMIT__;

/** "Version 1.0.0 (7fde3d9)", or "Version 1.0.0" without a known commit. */
export function versionLabel(version = APP_VERSION, commit = APP_COMMIT): string {
  return commit === "" ? `Version ${version}` : `Version ${version} (${commit})`;
}
