import { createClient } from '@sanity/client';
import { defineConfig, loadEnv } from 'vite';
import { createArchiveHandler } from './server/archive-page.ts';

const travelEntry = 'src/archive-travel.ts';
const builtTravelEntry = 'assets/archive-travel.js';
const optionsEntry = 'src/archive-options.ts';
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
          entryFileNames: (chunk) => ({ 'archive-travel': builtTravelEntry, 'archive-options': builtOptionsEntry }[chunk.name] ?? 'assets/[name]-[hash].js'),
        },
      },
    },
    plugins: [{
      name: 'archive-pages',
      configureServer(server) {
        server.middlewares.use(createArchiveHandler(client, `/${travelEntry}`, { allowDebug: true, optionsScript: `/${optionsEntry}` }));
      },
      configurePreviewServer(server) {
        server.middlewares.use(createArchiveHandler(client, `/${builtTravelEntry}`, { optionsScript: `/${builtOptionsEntry}` }));
      },
    }],
  };
});
