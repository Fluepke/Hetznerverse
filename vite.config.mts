import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';

import formatjs from '@formatjs/unplugin/vite';
import { optimizeLodashImports } from '@optimize-lodash/rollup-plugin';
import babel, { defineRolldownBabelPreset } from '@rolldown/plugin-babel';
import legacy from '@vitejs/plugin-legacy';
import react from '@vitejs/plugin-react';
import browserslist from 'browserslist';
import postcssPresetEnv from 'postcss-preset-env';
import Compress from 'rollup-plugin-gzip';
import { visualizer } from 'rollup-plugin-visualizer';
import {
  PluginOption,
  defineConfig,
  UserConfigFnPromise,
  UserConfig,
} from 'vite';
import manifestSRI from 'vite-plugin-manifest-sri';
import svgr from 'vite-plugin-svgr';

import { MastodonAssetsManifest } from './config/vite/plugin-assets-manifest.mts';
import { MastodonEmojiPickerData } from './config/vite/plugin-emoji-picker-data.mts';
import { MastodonThemes } from './config/vite/plugin-mastodon-themes.mts';
import { MastodonServiceWorkerChunkPaths } from './config/vite/plugin-sw-chunk-paths.mts';
import { MastodonServiceWorkerLocales } from './config/vite/plugin-sw-locales.mts';

const jsRoot = path.resolve(import.meta.dirname, 'app/javascript');
const compressBrotli = promisify(brotliCompress);

const cssAliasClasses: ReadonlyArray<string> = ['components', 'features'];

// Avoid parsing files which don't reference `propTypes`
const removePropTypesPreset = defineRolldownBabelPreset({
  preset: () => ({ plugins: ['transform-react-remove-prop-types'] }),
  rolldown: {
    filter: {
      code: /propTypes/i,
    },
  },
});

export const config: UserConfigFnPromise = async ({ mode, command }) => {
  const isProdBuild = mode === 'production' && command === 'build';

  let outDirName = 'packs-dev';
  if (mode === 'test' || mode === 'production') {
    outDirName = 'packs';
  }
  const outDir = path.resolve('public', outDirName);
  const entrypoints = await findEntrypoints();
  let applicationOnlyModules = new Set<string>();
  let deferredComposerModules = new Set<string>();
  let sharedPostModules = new Set<string>();

  return {
    root: jsRoot,
    base: `/${outDirName}/`,
    envDir: import.meta.dirname,
    resolve: {
      tsconfigPaths: true,
      alias: {
        '~/': `${jsRoot}/`,
        '@/': `${jsRoot}/`,
      },
    },
    css: {
      modules: {
        generateScopedName(name, filename) {
          let prefix = '';

          // Use the top two segments of the path as the prefix.
          const [parentDirName, dirName] = path
            .dirname(filename)
            .split(path.sep)
            .slice(-2)
            .map((dir) => dir.toLowerCase());

          // If the parent directory is in the cssAliasClasses list, use
          // the first four letters of it as the prefix, otherwise use the full name.
          if (parentDirName) {
            if (cssAliasClasses.includes(parentDirName)) {
              prefix = parentDirName.slice(0, 4);
            } else {
              prefix = parentDirName;
            }
          }

          // If we have a directory name, append it to the prefix.
          if (dirName) {
            prefix = `${prefix}_${dirName}`;
          }

          // If the file is not styles.module.scss or style.module.scss,
          // append the file base name to the prefix.
          const baseName = path.basename(
            filename,
            `.module${path.extname(filename)}`,
          );
          if (baseName !== 'styles' && baseName !== 'style') {
            prefix = `${prefix}_${baseName}`;
          }

          return `_${prefix}__${name}`;
        },
      },
      postcss: {
        plugins: [
          postcssPresetEnv({
            features: {
              'logical-properties-and-values': false,
            },
          }),
        ],
      },
    },
    server: {
      headers: {
        // This is needed in dev environment because we load the worker from `/dev-sw/dev-sw.js`,
        // but it needs to be scoped to the whole domain
        'Service-Worker-Allowed': '/',
      },
      hmr: true,
      ws: {
        // Forcing the protocol to be insecure helps if you are proxying your dev server with SSL,
        // because Vite still tries to connect to localhost.
        protocol: 'ws',
        // The client can't connect through the main Rails app proxy since it doesn't support
        // WebSockets. It needs to connect directly to Vite's server, that's why we set the port again
        clientPort: 3036,
      },
      port: 3036,
    },
    build: {
      commonjsOptions: { transformMixedEsModules: true },
      chunkSizeWarningLimit: 1 * 1024 * 1024, // 1MB
      sourcemap: true,
      emptyOutDir: mode !== 'production',
      manifest: true,
      outDir,
      assetsDir: 'assets',
      assetsInlineLimit: (filePath, _) =>
        /\.woff2?$/.exec(filePath) ? false : undefined,
      rolldownOptions: {
        input: entrypoints,
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'composer',
                includeDependenciesRecursively: false,
                test: (id) =>
                  /(?:\.[jt]sx?|\.svg\?react|\.mjs)$/.test(id) &&
                  deferredComposerModules.has(id),
              },
              {
                name: 'application-shared',
                minShareCount: 2,
                maxModuleSize: 6 * 1024,
                maxSize: 96 * 1024,
                includeDependenciesRecursively: false,
                test(id) {
                  return (
                    id.startsWith(`${jsRoot}/`) &&
                    /(?:\.[jt]sx?|\.svg\?react)$/.test(id) &&
                    applicationOnlyModules.has(id)
                  );
                },
              },
              {
                name: 'post-entrypoints-shared',
                minShareCount: 2,
                maxModuleSize: 16 * 1024,
                maxSize: 128 * 1024,
                includeDependenciesRecursively: false,
                test: (id) =>
                  /(?:\.[jt]sx?|\.svg\?react|\.mjs)$/.test(id) &&
                  sharedPostModules.has(id),
              },
            ],
          },
          chunkFileNames({ facadeModuleId, name }) {
            if (!facadeModuleId) {
              return '[name]-[hash].js';
            }
            if (/mastodon\/locales\/[a-zA-Z\-]+\.json/.exec(facadeModuleId)) {
              // put all locale files in `intl/`
              return 'intl/[name]-[hash].js';
            } else if (/node_modules\/@formatjs\//.exec(facadeModuleId)) {
              // use a custom name for formatjs polyfill files
              const newName = /node_modules\/@formatjs\/([^/]+)\//.exec(
                facadeModuleId,
              );

              if (newName?.[1]) {
                return `intl/[name]-${newName[1]}-[hash].js`;
              }
            } else if (name === 'index') {
              // Use a custom name for chunks, to avoid having too many of them called "index"
              const parts = facadeModuleId.split('/');

              const parent = parts.at(-2);

              if (parent) {
                return `${parent}-[name]-[hash].js`;
              }
            }
            return '[name]-[hash].js';
          },
          entryFileNames({ name }) {
            // If this is the service worker, don't add the hash to the name.
            if (name === 'sw') {
              return '[name].js';
            }
            // Otherwise, use the same value as chunkFileNames.
            return '[name]-[hash].js';
          },
        },
      },
    },
    experimental: {
      /**
       * Setting this causes Vite to not rely on the base config for import URLs,
       * and instead uses import.meta.url, which is what we want for proper CDN support.
       * @see https://github.com/mastodon/mastodon/pull/37310
       */
      renderBuiltUrl: () => undefined,
    },
    worker: {
      format: 'es',
    },
    plugins: [
      {
        name: 'mastodon:application-shared-modules',
        apply: 'build',
        buildEnd(error) {
          const applicationEntry = entrypoints.application;
          if (
            error ||
            !applicationEntry ||
            !this.getModuleInfo(applicationEntry)
          )
            return;
          const getModuleInfo = (id: string) => this.getModuleInfo(id);
          // Group small modules the web app already needs during startup.
          // Keep the other entrypoints' static dependencies out of this group.
          applicationOnlyModules = collectStaticModules(
            [applicationEntry],
            getModuleInfo,
          );
          const embedEntry = entrypoints.embed;
          const wrapstodonEntry = entrypoints.wrapstodon;
          if (embedEntry && wrapstodonEntry) {
            const embed = collectStaticModules([embedEntry], getModuleInfo);
            const wrapstodon = collectStaticModules(
              [wrapstodonEntry],
              getModuleInfo,
            );
            const postEntrypoints = ['application', 'embed', 'wrapstodon'];
            const unrelatedModules = collectStaticModules(
              Object.entries(entrypoints)
                .filter(([name]) => !postEntrypoints.includes(name))
                .map(([, entry]) => entry),
              getModuleInfo,
            );
            // Only join modules that all three entrypoints already load.
            sharedPostModules = new Set(
              [...applicationOnlyModules].filter(
                (id) =>
                  embed.has(id) &&
                  wrapstodon.has(id) &&
                  !unrelatedModules.has(id),
              ),
            );
          }
          const composerEntry = path.resolve(
            jsRoot,
            'mastodon/features/compose/panel.tsx',
          );
          deferredComposerModules = collectStaticModules(
            [composerEntry],
            getModuleInfo,
          );
          const nonComposerEntries = Object.entries(entrypoints)
            .filter(([name]) => name !== 'share')
            .map(([, entry]) => entry);
          for (const module of collectStaticModules(
            nonComposerEntries,
            getModuleInfo,
          )) {
            deferredComposerModules.delete(module);
          }
          const otherModules = collectStaticModules(
            Object.values(entrypoints).filter(
              (entry) => entry !== applicationEntry,
            ),
            getModuleInfo,
          );
          for (const module of otherModules) {
            applicationOnlyModules.delete(module);
          }
        },
      },
      {
        name: 'mastodon-plural-rules-locale-data',
        enforce: 'pre',
        load(id) {
          const localeDataRequest =
            /^(.*\/node_modules\/@formatjs\/intl-pluralrules\/locale-data\/[^/?]+\.js)\?with-plural-rules-polyfill$/;
          const localeDataPath = localeDataRequest.exec(id)?.[1];
          if (!localeDataPath) return;

          // Both imports can be fetched together. The polyfill must execute
          // first so the locale data registers with the polyfilled constructor.
          return {
            code: `import '@formatjs/intl-pluralrules/polyfill-force.js';\nimport ${JSON.stringify(localeDataPath)};`,
          };
        },
      },
      react(),
      babel({
        presets: [removePropTypesPreset],
      }),
      formatjs(),
      MastodonThemes(),
      MastodonAssetsManifest(),
      MastodonEmojiPickerData(),
      MastodonServiceWorkerLocales(),
      MastodonServiceWorkerChunkPaths(),
      legacy({
        renderLegacyChunks: false,
        modernPolyfills: true,
        modernTargets: browserslist.loadConfig({ path: process.cwd() }),
      }),
      isProdBuild && (Compress() as PluginOption),
      isProdBuild &&
        (Compress({
          filter: /\.(?:js|css)$|^assets\/(?:compact|cldr|iamcal)-[^/]+\.json$/,
          fileName: '.br',
          customCompression: (content) =>
            compressBrotli(Buffer.from(content), {
              params: { [constants.BROTLI_PARAM_QUALITY]: 9 },
            }),
          verifyContent: true,
        }) as PluginOption),
      command === 'build' &&
        manifestSRI({
          manifestPaths: ['.vite/manifest.json'],
        }),
      svgr(),
      // Old library types need to be converted
      optimizeLodashImports() as PluginOption,
      !!process.env.ANALYZE_BUNDLE_SIZE &&
        (visualizer({
          template: process.env.CI ? 'raw-data' : 'treemap',
        }) as PluginOption),
    ],
  } satisfies UserConfig;
};

function collectStaticModules(
  entrypoints: string[],
  getModuleInfo: (id: string) => {
    importedIds: string[];
  } | null,
) {
  const modules = new Set(entrypoints);
  for (const id of modules) {
    const info = getModuleInfo(id);
    if (!info) continue;
    for (const dependency of info.importedIds) modules.add(dependency);
  }
  return modules;
}

async function findEntrypoints() {
  const entrypoints: Record<string, string> = {
    sw: path.resolve(jsRoot, 'mastodon/service_worker/sw.ts'),
  };

  // First, JS entrypoints
  const jsEntrypointsDir = path.resolve(jsRoot, 'entrypoints');
  const jsEntrypoints = await readdir(jsEntrypointsDir, {
    withFileTypes: true,
  });
  const jsExtTest = /\.[jt]sx?$/;
  for (const file of jsEntrypoints) {
    if (file.isFile() && jsExtTest.test(file.name)) {
      entrypoints[file.name.replace(jsExtTest, '')] = path.resolve(
        jsEntrypointsDir,
        file.name,
      );
    }
  }

  // Next, SCSS entrypoints
  const scssEntrypointsDir = path.resolve(jsRoot, 'styles/entrypoints');
  const scssEntrypoints = await readdir(scssEntrypointsDir, {
    withFileTypes: true,
  });
  const scssExtTest = /\.s?css$/;
  for (const file of scssEntrypoints) {
    if (file.isFile() && scssExtTest.test(file.name)) {
      entrypoints[file.name.replace(scssExtTest, '')] = path.resolve(
        scssEntrypointsDir,
        file.name,
      );
    }
  }

  return entrypoints;
}

export default defineConfig(config);
