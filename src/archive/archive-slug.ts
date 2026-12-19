export const archiveSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function toArchiveSlug(title: string) {
  return title.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
