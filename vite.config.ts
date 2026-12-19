import { createClient } from '@sanity/client';
import { defineConfig, loadEnv, type Connect } from 'vite';
import { createArchiveHandler, stylesPath } from './server/archive-page.ts';

const travelEntry = 'src/archive/travel/archive-travel.ts';
const builtTravelEntry = 'assets/archive-travel.js';
const optionsEntry = 'src/archive/options/archive-options.ts';
const builtOptionsEntry = 'assets/archive-options.js';
const studioIndex = '/studio/index.html';

const handleStudioRoute: Connect.NextHandleFunction = (request, _response, next) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  if (url.pathname === '/studio' || url.pathname === '/studio/' ||
    (url.pathname.startsWith('/studio/') && request.headers.accept?.includes('text/html'))) {
    request.url = studioIndex + url.search;
  }
  next();
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['SANITY_', 'VITE_SANITY_']);
  const projectId = env.SANITY_PROJECT_ID || env.VITE_SANITY_PROJECT_ID;
  const dataset = env.SANITY_DATASET || env.VITE_SANITY_DATASET;
  const client = projectId && dataset ? createClient({
    projectId,
    dataset,
    apiVersion: '2025-02-19',
    perspective: 'published',
    useCdn: false,
  }) : null;

  return {
    define: {
      'process.env.SANITY_STUDIO_PROJECT_ID': JSON.stringify(env.SANITY_STUDIO_PROJECT_ID ?? ''),
      'process.env.SANITY_STUDIO_DATASET': JSON.stringify(env.SANITY_STUDIO_DATASET ?? ''),
    },
    build: {
      rollupOptions: {
        input: { index: 'index.html', studio: 'studio/index.html', 'archive-travel': travelEntry, 'archive-options': optionsEntry },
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
        server.middlewares.use(handleStudioRoute);
        server.middlewares.use((request, _response, next) => {
          const url = new URL(request.url ?? '/', 'http://localhost');
          if (url.pathname === stylesPath) {
            request.url = '/src/styles.css' + url.search;
          }
          next();
        });
        server.middlewares.use(createArchiveHandler(client, `/${travelEntry}`, { allowDebug: true, optionsScript: `/${optionsEntry}` }));
      },
      configurePreviewServer(server) {
        server.middlewares.use(handleStudioRoute);
        server.middlewares.use(createArchiveHandler(client, `/${builtTravelEntry}`, { optionsScript: `/${builtOptionsEntry}` }));
      },
    }],
  };
});
