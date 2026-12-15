import { readFile } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { toHTML, type PortableTextTypeComponent } from '@portabletext/to-html';
import type { SanityClient } from '@sanity/client';
import { createImageUrlBuilder } from '@sanity/image-url';
import { defineQuery } from 'groq';
import type { Connect } from 'vite';
import type { ArchiveIndexQueryResult, ArchiveNode, ArchiveQueryResult } from '../sanity.types.ts';
import { archiveSlugPattern, toArchiveSlug } from '../src/archive-slug.ts';
import { connectionProperties, iconProperties, projectIcon, type GraphPoint, type ProjectedIcon } from '../src/archive-camera.ts';
import { projectArchive } from './archive-graph.ts';

type Archive = NonNullable<ArchiveQueryResult>;
type ArchiveIcon = Archive['icons'][number];
type ArchivesBySlug = Map<string, ArchiveIndexQueryResult>;
type DatastoreImage = Extract<NonNullable<ArchiveNode['datastoreContent']>[number], { _type: 'image' }>;
type ImageUrlBuilder = ReturnType<typeof createImageUrlBuilder>;

const archiveIndexQuery = defineQuery(`*[_type == "archive" && defined(title)] | order(title asc) {_id, title, "slug": slug.current, visibility}`);

const archiveQuery = defineQuery(`*[_type == "archive" && _id == $id][0] {
  title,
  "startingIcon": startingIcon._ref,
  "icons": *[_type == "archiveNode" && archive._ref == ^._id] | order(title asc) {
    _id, title, kind, "connections": coalesce(connections[]._ref, []),
    "encrypted": kind == "gate" || (kind == "datastore" && defined(decryptPassword) && decryptPassword != ""),
    kind == "datastore" && _id == coalesce($iconId, ^.startingIcon._ref)
      && ($decrypt || !defined(decryptPassword) || decryptPassword == "") => {
      datastoreContent[_type != "image" || defined(asset->_id)], information
    },
    $decrypt && kind in ["gate", "datastore"] && _id == coalesce($iconId, ^.startingIcon._ref) => {
      decryptPassword
    }
  }
}`);

const stylesUrl = new URL('../src/styles.css', import.meta.url);
const stylesPath = '/archives.css';
const entities: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value: string | null) {
  return (value ?? '').replace(/[&<>"']/g, (character) => entities[character] ?? character);
}

function renderDatastoreContent(icon: ArchiveIcon, images: ImageUrlBuilder) {
  if (!('datastoreContent' in icon)) return '<p>This datastore is empty.</p>';
  if (!icon.datastoreContent?.length) {
    return icon.information?.trim()
      ? `<p class="icon-information-plain">${escapeHtml(icon.information)}</p>`
      : '<p>This datastore is empty.</p>';
  }

  const image: PortableTextTypeComponent<DatastoreImage> = ({ value }) => {
    if (!value.asset?._ref) return '';
    const src = images.image(value).width(1120).fit('max').auto('format').url();
    const caption = value.caption?.trim();
    return `<figure>
      <img src="${escapeHtml(src)}" alt="${escapeHtml(value.alt ?? '')}" loading="lazy" decoding="async">
      ${caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : ''}
    </figure>`;
  };
  return toHTML(icon.datastoreContent, { components: { types: { image } } });
}

function page(title: string, content: string, script?: string, overlay = '') {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} | Wireless Matrix Archives</title>
  <link rel="stylesheet" href="${stylesPath}">
</head>
<body>
  ${script ? '' : '<header><a href="/">Wireless Matrix Archives</a></header>'}
  <main class="archive-page${script ? ' archive-page--immersive' : ''}">${content}</main>
  ${overlay}
  ${script ? `<script type="module" src="${escapeHtml(script)}"></script>` : ''}
</body>
</html>`;
}

function renderArchiveEntry(title: string) {
  return `<dialog class="archive-entry" aria-label="Entering ${escapeHtml(title)}">
    <div class="archive-entry-terminal" aria-hidden="true">
      <p class="archive-entry-command">C:\\MATRIX&gt; JACKIN.EXE /VR</p>
      <p><span>Target node</span><strong>${escapeHtml(title.toUpperCase())}</strong></p>
      <p><span>Sim module</span><strong>Hot-sim online</strong></p>
      <p><span>Biofeedback filter</span><strong>Active</strong></p>
      <p><span>Simsense</span><strong>Synchronized</strong></p>
      <p><span>Persona</span><strong>Loaded</strong></p>
      <p><span>Matrix link</span><strong>Node handshake complete</strong></p>
      <p><span>VR interface</span><strong>Full immersion engaged</strong></p>
      <div class="archive-entry-progress"></div>
    </div>
    <div class="archive-entry-jump" aria-hidden="true">
      <canvas></canvas>
      <div class="archive-entry-glow"></div>
    </div>
    <form method="dialog"><button type="submit" autofocus>Skip intro</button></form>
  </dialog>`;
}

function renderArchiveExit() {
  return `<dialog class="archive-exit" aria-label="Disconnecting from archive">
    <div class="archive-exit-screen" aria-hidden="true">
      <p class="archive-exit-command">C:\\MATRIX&gt; JACKOUT.EXE</p>
      <p>&gt; CLOSING PERSONA SESSION <span>[OK]</span></p>
      <p>&gt; RELEASING SIMSENSE LINK <span>[OK]</span></p>
      <p>&gt; MATRIX CARRIER <span>[LOST]</span></p>
      <p class="archive-exit-countdown">DISCONNECT IN <span>3</span><span>2</span><span>1</span></p>
      <p class="archive-exit-offline">LINK OFFLINE</p>
    </div>
    <div class="archive-exit-flash" aria-hidden="true"></div>
    <form method="dialog"><button type="submit" autofocus>Skip shutdown</button></form>
  </dialog>`;
}

function renderArchiveIndex(archivesBySlug: ArchivesBySlug, name = '', error?: string) {
  const links = Array.from(archivesBySlug, ([slug, [archive, duplicate]]) =>
    duplicate || archive.visibility === 'private' ? '' : `<li><a href="/${slug}">${escapeHtml(archive.title)}</a></li>`,
  ).join('');

  return page('Archives', `
    <div class="archive-landing">
      <div class="archive-landing-intro">
        <h1>Explore the Matrix</h1>
        <p>Some archives are still answering on the wireless grid. Jack in to follow their connections, open datastores, and see what was left behind.</p>
      </div>
      <div class="archive-landing-options">
        <section aria-labelledby="public-archives">
          <h2 id="public-archives">Public archives</h2>
          ${links ? `<ul class="archive-list">${links}</ul>` : '<p>No public archives are available.</p>'}
        </section>
        <section aria-labelledby="connect-by-name">
          <h2 id="connect-by-name">Connect by name</h2>
          <p>Private archives aren’t listed here. Enter the name you were given to connect.</p>
          <form action="/" method="get" class="archive-lookup">
            <label for="archive-name">Archive name</label>
            <div class="archive-lookup-row">
              <input id="archive-name" name="name" type="text" value="${escapeHtml(name)}" required autocomplete="off" spellcheck="false"${error ? ' aria-invalid="true" aria-describedby="archive-lookup-error"' : ''}>
              <button type="submit">Connect</button>
            </div>
            ${error ? `<p id="archive-lookup-error" role="alert">${escapeHtml(error)}</p>` : ''}
          </form>
        </section>
      </div>
    </div>
  `);
}

function findArchivesByName(archives: ArchivesBySlug, name: string) {
  const normalize = (value: string) => value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  const target = normalize(name);
  if (!target) return [];

  const matches = [];
  for (const [slug, entries] of archives) {
    for (const entry of entries) {
      if (normalize(entry.title) === target) matches.push(slug);
    }
  }
  return matches.length || !archives.has(target) ? matches : [target];
}

type SceneIcon = ProjectedIcon & { icon: ArchiveIcon; world: GraphPoint };

function inlineStyle(properties: Record<string, string>) {
  return Object.entries(properties).map(([name, value]) => `${name}: ${value}`).join('; ');
}

function positionAttributes(sceneIcon: SceneIcon) {
  const { icon, world } = sceneIcon;
  return `data-icon="${escapeHtml(icon._id)}" data-world-x="${world.x}" data-world-y="${world.y}" style="${inlineStyle(iconProperties(sceneIcon))}"`;
}

function renderConnection(from: SceneIcon, to: SceneIcon, appearance?: 'secondary' | 'blocked') {
  return `<span class="graph-connection${appearance ? ` graph-connection--${appearance}` : ''}" aria-hidden="true"
    data-from="${escapeHtml(from.icon._id)}" data-to="${escapeHtml(to.icon._id)}"
    ${appearance === 'blocked' ? 'data-gate-edge' : ''}
    style="${inlineStyle(connectionProperties(from, to))}"></span>`;
}

function renderSymbol(icon: ArchiveIcon) {
  const kind = icon.kind ?? 'junction';
  const badge = kind === 'datastore' && icon.encrypted ? '<span class="graph-lock"></span>' : '';
  return `<span class="graph-symbol graph-symbol--${kind}" aria-hidden="true">${badge}</span>`;
}

function renderPasswordForm(icon: ArchiveIcon, action: string) {
  return `<dialog class="datastore-window" id="decrypt-window" aria-labelledby="decrypt-title">
    <form class="datastore-titlebar" method="dialog">
      <h2 id="decrypt-title">${escapeHtml(icon.title)}</h2>
      <button type="submit" class="datastore-close" aria-label="Close access-code prompt">&times;</button>
    </form>
    <form class="icon-decrypt" method="post" action="${escapeHtml(action)}" data-icon-id="${escapeHtml(icon._id)}" autocomplete="off">
      <label for="decrypt-code">Access code</label>
      <div class="decrypt-password-row">
        <input id="decrypt-code" name="code" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="128" required autofocus>
        <button type="submit">Decrypt</button>
      </div>
      <p class="icon-decrypt-status" role="status"></p>
    </form>
  </dialog>`;
}

function renderArchive(archive: Archive, icon: ArchiveIcon, path: string, startingId: string | null, fromId: string | null, approachId: string | null, script: string, images: ImageUrlBuilder, playEntry: boolean) {
  const { connections, nearbyIcons, distantIcons, camera } = projectArchive(archive, icon._id, startingId, fromId);
  const current = { icon, world: camera.origin, ...projectIcon(camera.origin, camera) };

  function destinationHref(targetId: string) {
    return targetId === startingId ? path : `${path}?${new URLSearchParams({ icon: targetId })}`;
  }

  const nearLinks = nearbyIcons.flatMap((source, index) =>
    nearbyIcons.slice(index + 1)
      .filter((target) => connections.get(source.icon._id)?.has(target.icon._id))
      .map((target) => renderConnection(source, target, 'secondary')),
  ).join('');

  const nearMarkup = nearbyIcons.map((neighbor) => {
    const destination = escapeHtml(destinationHref(neighbor.icon._id));
    const blocked = icon.kind === 'gate' && neighbor.icon._id !== approachId;
    const attributes = blocked ? `role="link" aria-disabled="true" data-gate-destination="${destination}"` : `href="${destination}"`;
    const title = escapeHtml(neighbor.icon.title);
    return `
      ${renderConnection(current, neighbor, blocked ? 'blocked' : undefined)}
      <div class="graph-position" ${positionAttributes(neighbor)}>
        <span class="graph-pad" aria-hidden="true"></span>
        ${neighbor.icon.kind === 'gate' ? `
          <div class="graph-icon">
            <div class="graph-label graph-gate-label">
              <button type="button" class="graph-gate-lock graph-enter-action" aria-label="Lock ${title}" aria-haspopup="dialog" aria-controls="gate-lock-window" hidden>Lock</button>
              <a class="graph-destination graph-label-text" ${attributes} draggable="false">${title}</a>
            </div>
            <a class="graph-destination" ${attributes} draggable="false" tabindex="-1" aria-hidden="true">${renderSymbol(neighbor.icon)}</a>
          </div>` : `
          <a class="graph-icon graph-destination" ${attributes} draggable="false">
            <span class="graph-label">${title}</span>
            ${renderSymbol(neighbor.icon)}
          </a>`}
      </div>`;
  }).join('');

  const distantMarkup = distantIcons.map((destination) => `
    ${nearbyIcons.filter((source) => connections.get(source.icon._id)?.has(destination.icon._id))
      .map((source) => renderConnection(source, destination, 'secondary')).join('')}
    <div class="graph-position graph-position--distant" ${positionAttributes(destination)}
      role="img" aria-label="Distant icon">
      <span class="graph-pad" aria-hidden="true"></span>
      <span class="graph-icon graph-distant" aria-hidden="true">
        ${destination.icon.kind === 'gate' ? renderSymbol(destination.icon) : '<span class="graph-symbol graph-symbol--junction"></span>'}
      </span>
    </div>
  `).join('');

  const datastore = icon.kind === 'datastore';
  return page(archive.title ?? 'Archive', `
    <div class="dungeon-heading">
      <h1>${escapeHtml(archive.title)}</h1>
      <a class="archive-disconnect" href="/">Disconnect</a>
    </div>
    <section class="archive-graph" aria-label="Local archive graph" tabindex="0" data-camera="${escapeHtml(JSON.stringify(camera))}">
      <canvas class="graph-floor" aria-hidden="true"></canvas>
      <div class="graph-world">
        <div class="graph-position graph-position--current" ${positionAttributes(current)}>
          <span class="graph-pad" aria-hidden="true"></span>
          <div class="graph-icon graph-current" aria-current="location">
            ${icon.encrypted || datastore ? `
              <h2 class="graph-icon-heading" id="icon-title" tabindex="-1">
                <button type="button" class="graph-enter${icon.encrypted ? ' graph-decrypt' : ''}" ${icon.kind === 'gate' ? 'data-gate-trigger' : ''} aria-haspopup="dialog" aria-controls="${icon.encrypted ? 'decrypt-window' : 'datastore-window'}">
                  <span class="graph-label">
                    <span class="graph-enter-action">${icon.encrypted ? 'Decrypt' : 'Enter'}</span>
                    <span class="graph-label-text">${escapeHtml(icon.title)}</span>
                  </span>
                  ${renderSymbol(icon)}
                </button>
              </h2>` : `
                <h2 class="graph-label" id="icon-title" tabindex="-1">${escapeHtml(icon.title)}</h2>
                <span class="graph-symbol graph-symbol--junction" aria-hidden="true"></span>`}
          </div>
        </div>
        ${nearLinks}
        ${nearMarkup}
        ${distantMarkup}
      </div>
      ${nearbyIcons.length ? '' : '<p class="graph-empty">No connections from this icon.</p>'}
    </section>
    ${icon.kind === 'gate' || nearbyIcons.some(({ icon }) => icon.kind === 'gate') ? `
      <dialog class="datastore-window" id="gate-lock-window" aria-labelledby="gate-lock-title" aria-describedby="gate-lock-description">
        <div class="datastore-titlebar"><h2 id="gate-lock-title">Lock this gate?</h2></div>
        <form id="gate-lock-cancel" method="dialog"></form>
        <form class="gate-lock-confirmation" method="dialog" autocomplete="off">
          <p id="gate-lock-description">You’ll need the access code to open it again.</p>
          <label for="gate-new-code">New access code (optional)</label>
          <input id="gate-new-code" type="text" maxlength="128" pattern=".*\\S.*" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" aria-describedby="gate-code-hint">
          <p id="gate-code-hint">Leave blank to keep the current code.</p>
          <div class="gate-lock-actions">
            <button type="submit" form="gate-lock-cancel" value="cancel" autofocus>Cancel</button>
            <button type="submit" value="lock">Lock</button>
          </div>
        </form>
      </dialog>` : ''}
    ${icon.encrypted ? renderPasswordForm(icon, destinationHref(icon._id)) : ''}
    ${datastore ? `
      <dialog class="datastore-window" id="datastore-window" aria-labelledby="datastore-title">
        <form class="datastore-titlebar" method="dialog">
          <h2 id="datastore-title">${escapeHtml(icon.title)}</h2>
          <button type="submit" class="datastore-close" aria-label="Close datastore" autofocus>&times;</button>
        </form>
        <div class="icon-information">${icon.encrypted ? '' : renderDatastoreContent(icon, images)}</div>
      </dialog>` : ''}
  `, script, `${playEntry ? renderArchiveEntry(archive.title ?? 'Archive') : ''}${renderArchiveExit()}`);
}

function cameFromLandingPage(request: IncomingMessage) {
  const { referer, host } = request.headers;
  if (request.headers['sec-fetch-mode'] !== 'navigate' || !referer || !URL.canParse(referer)) return false;
  const source = new URL(referer);
  return source.host === host && source.pathname === '/';
}

async function readGamePassword(request: IncomingMessage) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') return null;
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 4096) return null;
    chunks.push(chunk);
  }
  const fields = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  const password = fields.get('code') ?? fields.get('password');
  return password && password.length <= 128 ? password : null;
}

export function createArchiveHandler(client: SanityClient | null, script: string): Connect.NextHandleFunction {
  return async function archives(request, response, next) {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const segment = url.pathname.slice(1).replace(/\/$/, '');
    const slug = archiveSlugPattern.test(segment) ? segment : undefined;
    if (!slug && url.pathname !== '/' && url.pathname !== stylesPath) return next();

    const decrypt = request.method === 'POST' && Boolean(slug);
    if (request.method !== 'GET' && request.method !== 'HEAD' && !decrypt) {
      response.writeHead(405, { Allow: slug ? 'GET, HEAD, POST' : 'GET, HEAD' }).end();
      return;
    }

    if (!decrypt && slug && url.searchParams.has('from')) {
      url.searchParams.delete('from');
      response.writeHead(302, { Location: url.pathname + url.search, 'Cache-Control': 'no-store' }).end();
      return;
    }

    function send(status: number, body: string, contentType = 'text/html') {
      response.writeHead(status, {
        'Content-Type': `${contentType}; charset=utf-8`,
        'Cache-Control': 'no-store',
      }).end(request.method === 'HEAD' ? undefined : body);
    }

    function showMessage(status: number, message: string, title = 'Archives') {
      send(status, page(title, `
        <div class="dungeon-heading"><h1>${escapeHtml(title)}</h1></div>
        <p>${message}</p>
      `));
    }

    try {
      if (url.pathname === stylesPath) {
        return send(200, await readFile(stylesUrl, 'utf8'), 'text/css');
      }
      if (!client) return showMessage(503, 'The Sanity connection is missing.');
      const password = decrypt ? await readGamePassword(request) : null;
      if (decrypt && !password) return send(400, 'Enter an access code.', 'text/plain');

      const entries = await client.fetch(archiveIndexQuery);
      const archivesBySlug: ArchivesBySlug = new Map();
      for (const entry of entries) {
        const archiveSlugValue = entry.slug ?? toArchiveSlug(entry.title);
        if (!archiveSlugPattern.test(archiveSlugValue)) continue;
        const matches = archivesBySlug.get(archiveSlugValue) ?? [];
        matches.push(entry);
        archivesBySlug.set(archiveSlugValue, matches);
      }

      if (!slug) {
        const name = url.searchParams.get('name');
        if (name === null) return send(200, renderArchiveIndex(archivesBySlug));

        const [match, duplicate] = findArchivesByName(archivesBySlug, name);
        if (!match) {
          const error = name.trim() ? 'No archive found with that name.' : 'Enter an archive name.';
          return send(404, renderArchiveIndex(archivesBySlug, name, error));
        }
        if (duplicate || (archivesBySlug.get(match)?.length ?? 0) > 1) {
          return send(409, renderArchiveIndex(archivesBySlug, name, 'More than one archive matches. Check the name you were given.'));
        }
        response.writeHead(302, { Location: `/${match}`, 'Cache-Control': 'no-store' }).end();
        return;
      }

      const [entry, duplicate] = archivesBySlug.get(slug) ?? [];
      if (duplicate) return showMessage(409, 'More than one archive uses this address.');
      if (!entry) return showMessage(404, 'This archive is not published.');

      const selectedId = url.searchParams.get('icon') || null;
      const archive = await client.fetch(archiveQuery, { id: entry._id, iconId: selectedId, decrypt });
      if (!archive) return showMessage(404, 'This archive is not published.');

      const title = archive.title ?? entry.title;
      const startingId = archive.startingIcon
        ?? archive.icons.find(({ kind, title }) => kind === 'junction' && title?.trim().toLowerCase() === 'starting icon')?._id
        ?? null;
      const entryIconId = selectedId || startingId;
      const icon = archive.icons.find(({ _id }) => _id === entryIconId);

      if (!icon) {
        return selectedId
          ? showMessage(404, 'This icon is not in the published archive.', title)
          : showMessage(409, 'Set a starting icon to enter this archive.', title);
      }
      const from = request.headers['x-archive-from'];
      const approach = request.headers['x-archive-approach'];
      const images = createImageUrlBuilder(client);
      if (decrypt) {
        if (!icon.encrypted || !('decryptPassword' in icon) || password !== icon.decryptPassword) {
          return send(403, 'Incorrect access code.', 'text/plain');
        }
        return icon.kind === 'gate'
          ? send(204, '', 'text/plain')
          : send(200, renderDatastoreContent(icon, images));
      }
      const fromId = typeof from === 'string' ? from : null;
      const approachId = typeof approach === 'string' ? approach : fromId;
      const playEntry = !selectedId && cameFromLandingPage(request);
      return send(200, renderArchive(archive, icon, `/${slug}`, startingId, fromId, approachId, script, images, playEntry));
    } catch (error) {
      console.error('Archive page failed', error);
      return showMessage(503, 'The archives are temporarily unavailable.');
    }
  };
}
