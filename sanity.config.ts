import { defineConfig, getPublishedId } from 'sanity';
import { structureTool } from 'sanity/structure';
import { archive } from './sanity/schema/archive.ts';
import { archiveNode } from './sanity/schema/archive-node.ts';
import { archiveIconTemplates, archiveStructure } from './sanity/structure.ts';

const projectId = process.env.SANITY_STUDIO_PROJECT_ID;

if (!projectId) {
  throw new Error('Set SANITY_STUDIO_PROJECT_ID to connect Sanity Studio.');
}

export default defineConfig({
  title: 'Wireless Matrix Archives',
  projectId,
  dataset: process.env.SANITY_STUDIO_DATASET || 'production',
  plugins: [structureTool({ structure: archiveStructure, keepPanesOnCreate: true })],
  document: {
    newDocumentOptions: (options, { creationContext }) => {
      if (creationContext.type !== 'document' || creationContext.schemaType !== 'archive') {
        return options;
      }

      const archiveId = getPublishedId(creationContext.documentId);
      return [
        ...options,
        ...archiveIconTemplates.map(({ id }) => ({
          templateId: id,
          parameters: { archiveId },
        })),
      ];
    },
  },
  schema: {
    types: [archive, archiveNode],
    templates: (templates) => [
      ...templates.filter(({ id }) => id !== 'archiveNode'),
      ...archiveIconTemplates,
    ],
  },
});
