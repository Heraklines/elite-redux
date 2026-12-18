/*
 * SPDX-FileCopyrightText: 2024-2026 Pagefault Games
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defineConfig, loadEnv, type PluginOption, type UserConfig, type UserConfigFnPromise } from "vite";

/**
 * Default config object used for both Vitest and local dev runs.
 */
export const sharedConfig: UserConfigFnPromise = async ({ mode }) => {
  const opts = {
    clearScreen: false,
    appType: "mpa",
    build: {
      sourcemap: mode !== "production" && mode !== "standalone",
      chunkSizeWarningLimit: 10000,
      minify: "oxc",
      rolldownOptions: {
        // TODO: Review if we even need this anymore in v8.0
        onwarn(warning, defaultHandler) {
          // Suppress "Module level directives cause errors when bundled" warnings
          if (warning.code === "MODULE_LEVEL_DIRECTIVE") {
            return;
          }
          defaultHandler(warning);
        },
        checks: {
          // For some stupid reason, Phaser uses direct eval when loading scene classes, producing errors for a method
          // that we actively never use
          eval: false,
        },
        // Enable more aggressive tree-shaking for production builds, but disable them during dev builds (including the beta site)
        // to ensure removing statements does not mask hidden errors.
        treeshake: {
          manualPureFunctions: mode === "production" ? ["console.debug", "console.log"] : [],
          propertyReadSideEffects: mode === "production" ? false : "always",
          unknownGlobalSideEffects: mode !== "production",
          // TODO: This one is a bit iffy (hence why I'm disabling it for now)
          // propertyWriteSideEffects: mode === "production" ? false : "always",
        },
        // TODO: Look into configuring more rolldown options for smaller bundle size
        output: {
          keepNames: true,
          // Needed to prevent import timing issues with the phaser3 rex plugins
          strictExecutionOrder: true,
          // Split multi-MB static ER data tables into dedicated, long-lived cacheable chunks
          // so gameplay code updates don't force players to re-download 12+ MB of static data.
          manualChunks(id) {
            if (id.includes("src/data/elite-redux/er-species")) {
              return "er-data-species";
            }
            if (id.includes("src/data/elite-redux/er-trainers")) {
              return "er-data-trainers";
            }
            if (id.includes("src/data/elite-redux/er-sprite-manifest")) {
              return "er-data-sprites";
            }
            if (id.includes("src/data/balance/tm-species-map")) {
              return "er-data-tms";
            }
            return;
          },
          minify: {
            mangle: {
              keepNames: true,
            },
            compress: {
              keepNames: { class: true, function: true },
            },
          },
        },
      },
    },
    resolve: {
      tsconfigPaths: true,
    },
    plugins: [] as PluginOption[],
  } satisfies UserConfig;

  if (!process.env.MERGE_REPORTS) {
    opts.plugins = [
      (await import("./plugins/vite/vite-minify-json-plugin")).minifyPublicJsonFiles(),
      (await import("./plugins/vite/namespaces-i18n-plugin")).LocaleNamespace(),
      (await import("unplugin-inline-enum/vite")).default({ scanDir: "src" }),
      (await import("./plugins/vite/llm-director-log-plugin")).llmDirectorLogPlugin(),
      (await import("./plugins/vite/build-id-plugin")).buildIdPlugin(),
      // Local-only dev-tools log capture endpoint (POST /__devlog → dev-logs/).
      // `apply: "serve"` means it self-excludes from all production builds.
      (await import("./plugins/vite/dev-log-plugin")).devLogPlugin(),
    ];
  }
  return opts;
};

// biome-ignore lint/style/noDefaultExport: required for Vite
export default defineConfig(async config => {
  const { mode, command } = config;
  const env = loadEnv(mode, process.cwd());
  const envPort = Number(env.VITE_PORT);
  // Dev-only sprite review overlay (see scripts/start-review.mjs); builds never load it.
  const overlayDir = command === "serve" ? process.env.ASSET_OVERLAY_DIR : undefined;
  const shared = await sharedConfig(config);
  if (mode === "standalone" && process.env.ER_BOOT_ASSETS) {
    const { bootAssets } = await import("./plugins/vite/boot-assets");
    shared.plugins = [...(shared.plugins ?? []), bootAssets(process.env.ER_BOOT_ASSETS)];
  }
  if (overlayDir) {
    const { assetOverlayPlugin } = await import("./plugins/vite/asset-overlay-plugin");
    shared.plugins = [...(shared.plugins ?? []), assetOverlayPlugin(overlayDir)];
  }

  return {
    ...shared,
    base: "",
    publicDir: command === "serve" ? "assets" : false,
    server: {
      port: Number.isNaN(envPort) ? 8000 : envPort,
    },
  } satisfies UserConfig;
});
