import type { PluginOption, UserConfig } from "vite";

/**
 * The Vite config of a Worker site: `nativeBuiltins()` first, `siteScript()`, the Cloudflare plugin with
 * `remoteBindings: false` (so `npm run dev` needs no sign-in) and React Router, the Worker bundle minified, and
 * tsconfig paths. Pass the site's own `reactRouter` and `cloudflare` plugin functions; `vars` are Worker vars the build
 * writes. Use as `export default siteViteConfig({ reactRouter, cloudflare })`.
 */
export function siteViteConfig(plugins: {
  reactRouter: () => PluginOption;
  cloudflare: (options: object) => PluginOption;
  vars?: Record<string, string>;
}): UserConfig;
