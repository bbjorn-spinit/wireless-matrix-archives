import { createArchiveClient } from '../../server/archive-client.ts';
import { createArchiveHandler, archiveScripts } from '../../server/archive-page.ts';

const handle = createArchiveHandler(createArchiveClient(process.env), archiveScripts.travel, {
  optionsScript: archiveScripts.options,
});

export default async function archives(request: Request) {
  return await handle(request) ?? new Response('Not found.', { status: 404 });
}

export const config = {
  path: ['/', '/:archive([a-z0-9]+(?:-[a-z0-9]+)*)', '/:archive([a-z0-9]+(?:-[a-z0-9]+)*)/'],
  excludedPath: ['/studio', '/studio/'],
};
