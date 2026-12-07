// The Vite config every Worker site of the network (julieedwards.info, indgamers.com) repeated: nativeBuiltins first,
// siteScript, the Cloudflare plugin and React Router. The plugins are the site's own packages, passed in, so this
// package keeps no dependencies.
import { nativeBuiltins } from "./native-builtins.mjs";
import { siteScript } from "./site-script.mjs";

/**
 * @param {{ reactRouter: () => import("vite").PluginOption, cloudflare: (options: object) => import("vite").PluginOption, vars?: Record<string, string> }} plugins
 *   the site's `reactRouter` (from @react-router/dev/vite) and `cloudflare` (from @cloudflare/vite-plugin).
 *   `vars` are Worker vars written into the build (a site's DEPLOY_SHA placeholder).
 * @returns {import("vite").UserConfig}
 */
export function siteViteConfig({ reactRouter, cloudflare, vars }) {
  return {
    plugins: [
      // First: Prelum's render imports @ungap/structured-clone, and Workers have structuredClone.
      nativeBuiltins(),
      // app/site.ts and the Capsomer behavior it imports, bundled into /site.js, the page's only script.
      siteScript(),
      // remoteBindings: false, so `npm run dev` needs no Cloudflare sign-in.
      cloudflare({
        viteEnvironment: { name: "ssr" },
        remoteBindings: false,
        ...(vars ? { config: { vars } } : {}),
      }),
      reactRouter(),
    ],
    // The Worker bundle; Vite leaves SSR output unminified by default.
    environments: { ssr: { build: { minify: true } } },
    resolve: { tsconfigPaths: true },
  };
}
