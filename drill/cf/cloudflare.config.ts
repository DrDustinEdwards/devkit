// The cf rollback drill's test Worker (rollback-drill-cf.yml), on workers.dev only: no route, no bindings, no ids. The account
// comes from CLOUDFLARE_ACCOUNT_ID in the drill's environment. cf has no `--var`, so the two values the drill plants are read
// from the environment when cf builds: DRILL_MODE (bad unless the known good deploy says otherwise) and the commit.
import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "devkit-rollback-drill-cf",
    compatibilityDate: "2026-10-01",
    compatibilityFlags: ["enable_request_signal"],
    entrypoint: "../worker.mjs",
    workersDev: true,
    previewUrls: false,
    env: {
      DRILL_MODE: bindings.text(process.env.DRILL_MODE ?? "bad"),
      DEPLOY_SHA: bindings.text(process.env.GITHUB_SHA ?? "unknown"),
    },
  },
});
