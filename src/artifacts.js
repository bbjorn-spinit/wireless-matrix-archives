import { createClient } from '@sanity/client';
import { defineQuery } from 'groq';
import { sampleArtifact } from './rimfrost.js';

const projectId = import.meta.env.VITE_SANITY_PROJECT_ID;
const client = projectId ? createClient({
  projectId,
  dataset: import.meta.env.VITE_SANITY_DATASET || 'production',
  apiVersion: '2025-02-19',
  perspective: 'published',
  useCdn: false,
}) : null;

const artifactsAtNode = defineQuery(`*[_type == "artifact" && node == $node] | order(_createdAt asc) {
  title,
  body,
  "imageUrl": image.asset->url,
  "imageAlt": image.alt
}`);

export function getArtifacts(node) {
  if (client) return client.fetch(artifactsAtNode, { node });
  return Promise.resolve(node === 'archive' ? [sampleArtifact] : []);
}
