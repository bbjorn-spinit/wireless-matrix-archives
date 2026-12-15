import { createClient } from '@sanity/client';
import { defineConfig, loadEnv } from 'vite';
import { createArchiveHandler } from './server/archive-page.ts';

const travelEntry = 'src/archive-travel.ts';
const builtTravelEntry = 'assets/archive-travel.js';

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
        input: { index: 'index.html', 'archive-travel': travelEntry },
        output: {
          entryFileNames: (chunk) => chunk.name === 'archive-travel' ? builtTravelEntry : 'assets/[name]-[hash].js',
        },
      },
    },
    plugins: [{
      name: 'archive-pages',
      configureServer(server) {
        server.middlewares.use(createArchiveHandler(client, `/${travelEntry}`));
      },
      configurePreviewServer(server) {
        server.middlewares.use(createArchiveHandler(client, `/${builtTravelEntry}`));
      },
    }],
  };
});
