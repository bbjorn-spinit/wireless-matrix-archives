import { defineCliConfig } from 'sanity/cli';

export default defineCliConfig({
  typegen: {
    path: './server/**/*.ts',
    schema: '.sanity/typegen-schema.json',
    generates: './sanity.types.ts',
  },
  api: {
    projectId: process.env.SANITY_STUDIO_PROJECT_ID,
    dataset: process.env.SANITY_STUDIO_DATASET || 'production',
  },
});
