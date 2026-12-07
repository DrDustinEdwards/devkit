import assert from "node:assert/strict";
import { test } from "node:test";
import { siteViteConfig } from "../vite/site-config.mjs";

const names = (config) => config.plugins.flat().map((plugin) => plugin?.name ?? plugin);

test("siteViteConfig puts nativeBuiltins first, the site script next, then the site's own plugins", () => {
  const seen = [];
  const config = siteViteConfig({
    reactRouter: () => "react-router",
    cloudflare: (options) => (seen.push(options), "cloudflare"),
  });
  assert.equal(config.plugins.length, 4);
  assert.equal(config.plugins.at(-2), "cloudflare");
  assert.equal(config.plugins.at(-1), "react-router");
  assert.deepEqual(seen, [{ viteEnvironment: { name: "ssr" }, remoteBindings: false }]);
  assert.equal(config.environments.ssr.build.minify, true);
  assert.equal(config.resolve.tsconfigPaths, true);
  assert.equal(names(config).length, 4);
});

test("siteViteConfig writes the Worker vars it is given into the Cloudflare plugin's config", () => {
  const seen = [];
  siteViteConfig({
    reactRouter: () => "r",
    cloudflare: (options) => (seen.push(options), "c"),
    vars: { DEPLOY_SHA: "" },
  });
  assert.deepEqual(seen[0].config, { vars: { DEPLOY_SHA: "" } });
});
