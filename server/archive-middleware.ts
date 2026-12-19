import { Readable } from 'node:stream';
import type { Connect } from 'vite';
import type { createArchiveHandler } from './archive-page.ts';

export function archiveMiddleware(handle: ReturnType<typeof createArchiveHandler>): Connect.NextHandleFunction {
  return async (request, response, next) => {
    try {
      const headers = new Headers();
      for (let i = 0; i < request.rawHeaders.length; i += 2) {
        headers.append(request.rawHeaders[i], request.rawHeaders[i + 1]);
      }

      const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
      const body = request.method === 'POST' ? Readable.toWeb(request) as ReadableStream<Uint8Array> : null;
      const result = await handle({ url: url.href, headers, method: request.method ?? 'GET', body });
      if (!result) return next();

      const payload = result.body ? Buffer.from(await result.arrayBuffer()) : undefined;
      response.writeHead(result.status, Object.fromEntries(result.headers)).end(payload);
    } catch (error) {
      next(error);
    }
  };
}
