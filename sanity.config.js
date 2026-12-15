import { defineConfig } from 'sanity';
import { structureTool } from 'sanity/structure';
import { artifact } from './sanity/schema.js';

export default defineConfig({
  title: 'Wireless Matrix Archives',
  projectId: process.env.SANITY_STUDIO_PROJECT_ID,
  dataset: process.env.SANITY_STUDIO_DATASET || 'production',
  plugins: [structureTool()],
  schema: { types: [artifact] },
});
