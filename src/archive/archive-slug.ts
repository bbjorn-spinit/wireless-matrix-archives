const archiveSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const reservedArchiveSlugs = new Set(['studio']);

export function validateArchiveSlug(slug: string): true | string {
  if (!archiveSlugPattern.test(slug)) return 'Use lowercase letters, numbers, and single hyphens.';
  if (reservedArchiveSlugs.has(slug)) return `The slug "${slug}" is reserved. Choose another slug.`;
  return true;
}

export function toArchiveSlug(title: string) {
  return title.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
