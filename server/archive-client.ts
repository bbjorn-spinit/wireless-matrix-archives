import { createClient } from '@sanity/client';

export function createArchiveClient(env: Record<string, string | undefined>) {
  const projectId = env.SANITY_PROJECT_ID || env.VITE_SANITY_PROJECT_ID;
  const dataset = env.SANITY_DATASET || env.VITE_SANITY_DATASET;

  return projectId && dataset ? createClient({
    projectId,
    dataset,
    apiVersion: '2025-02-19',
    perspective: 'published',
    useCdn: false,
  }) : null;
}
