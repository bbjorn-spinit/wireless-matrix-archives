import { createClient } from '@sanity/client';
import { defineConfig, loadEnv } from 'vite';
import { createArchiveHandler, stylesPath } from './server/archive-page.ts';

const travelEntry = 'src/archive/travel/archive-travel.ts';
const builtTravelEntry = 'assets/archive-travel.js';
const optionsEntry = 'src/archive/options/archive-options.ts';
const builtOptionsEntry = 'assets/archive-options.js';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['SANITY_', 'VITE_SANITY_']);
  const projectId = env.SANITY_PROJECT_ID || env.VITE_SANITY_PROJECT_ID;
  const client = projectId ? createClient({
    projectId,
    dataset: env.SANITY_DATASET || env.VITE_SANITY_DATASET || 'production',
    apiVersion: '2025-02-19',
    perspective: 'published',
    useCdn: false,
  }) : null;

  return {
    build: {
      rollupOptions: {
        input: { index: 'index.html', 'archive-travel': travelEntry, 'archive-options': optionsEntry },
        output: {
          // Server-rendered pages link to the same CSS bundle as index.html.
          assetFileNames: (asset) => asset.names.includes('index.css') ? stylesPath.slice(1) : 'assets/[name]-[hash][extname]',
          entryFileNames: (chunk) => ({ 'archive-travel': builtTravelEntry, 'archive-options': builtOptionsEntry }[chunk.name] ?? 'assets/[name]-[hash].js'),
        },
      },
    },
    plugins: [{
      name: 'archive-pages',
      configureServer(server) {
        server.middlewares.use((request, _response, next) => {
          if (request.url?.split('?')[0] === stylesPath) {
            request.url = '/src/styles.css' + request.url.slice(stylesPath.length);
          }
          next();
        });
        server.middlewares.use(createArchiveHandler(client, `/${travelEntry}`, { allowDebug: true, optionsScript: `/${optionsEntry}` }));
      },
      configurePreviewServer(server) {
        server.middlewares.use(createArchiveHandler(client, `/${builtTravelEntry}`, { optionsScript: `/${builtOptionsEntry}` }));
      },
    }],
  };
});
