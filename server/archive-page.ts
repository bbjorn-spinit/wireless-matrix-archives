import { toHTML, type PortableTextTypeComponent } from '@portabletext/to-html';
import type { SanityClient } from '@sanity/client';
import { createImageUrlBuilder } from '@sanity/image-url';
import { defineQuery } from 'groq';
import type { ArchiveIndexQueryResult, ArchiveNode, ArchiveQueryResult } from '../sanity.types.ts';
import { controlActions, controlArtwork } from '../src/archive/control/archive-control.ts';
import { icePrograms } from '../src/archive/ice-combat/archive-ice-combat.ts';
import { portalArtwork, projectPortal } from '../src/archive/portal/archive-portal.ts';
import { surveyArtwork } from '../src/archive/survey/archive-survey.ts';
import { archiveColorFields, archiveColorPattern, resolveArchiveTheme } from '../src/archive/archive-theme.ts';
import { toArchiveSlug, validateArchiveSlug } from '../src/archive/archive-slug.ts';
import { connectionProperties, iconProperties, projectIcon, type GraphPoint, type ProjectedIcon } from '../src/archive/archive-camera.ts';
import { projectArchive } from './archive-graph.ts';

type Archive = NonNullable<ArchiveQueryResult>;
type ArchiveIcon = Archive['icons'][number];
type ArchivesBySlug = Map<string, ArchiveIndexQueryResult>;
type DatastoreImage = Extract<NonNullable<ArchiveNode['datastoreContent']>[number], { _type: 'image' }>;
type ImageUrlBuilder = ReturnType<typeof createImageUrlBuilder>;
type DatastoreContent = {
  datastoreContent?: ArchiveNode['datastoreContent'] | null;
  information?: string | null;
};

const archiveIndexQuery = defineQuery(`*[_type == "archive" && defined(title)] | order(title asc) {_id, title, "slug": slug.current, visibility}`);

const archiveQuery = defineQuery(`*[_type == "archive" && _id == $id][0] {
  title, theme, customPalette,
  "startingIcon": startingIcon._ref,
  "icons": *[_type == "archiveNode" && archive._ref == ^._id] | order(title asc) {
    _id, title, kind, "connections": coalesce(connections[]._ref, []),
    "watched": coalesce(iceTrigger.watchedIcons[]._ref, []),
    "watchRules": coalesce(iceTrigger.watchRules[defined(icon._ref)]{_key, "id": icon._ref,
      "arrival": coalesce(arrival, 100), "interaction": coalesce(interaction, 0)}, []),
    "iceType": iceTrigger.iceType, "difficulty": iceTrigger.difficulty,
    "portalArchiveId": portalArchive._ref,
    surveyMode, "surveyTargets": coalesce(surveyTargets[]._ref, []),
    "controlActions": select(
      kind == "control" && _id == coalesce($iconId, ^.startingIcon._ref) =>
        controlActions[]{
          label, description, response,
          commands[]{
            action, "targetId": target._ref,
            "remoteDatastore": select(action == "read" =>
              target->{
                kind == "datastore" && archive._ref == $id && (!defined(decryptPassword) || decryptPassword == "") => {
                  datastoreContent[_type != "image" || defined(asset->_id)], information
                }
              }
            )
          }
        }
    ),
    "controlCommands": select(
      kind == "control" && _id == coalesce($iconId, ^.startingIcon._ref) =>
        controlCommands[]{
          label, description, action, "targetId": target._ref,
          "remoteDatastore": select(action == "read" =>
            target->{
              kind == "datastore" && archive._ref == $id && (!defined(decryptPassword) || decryptPassword == "") => {
                datastoreContent[_type != "image" || defined(asset->_id)], information
              }
            }
          )
        }
    ),
    controlAction, "controlTargetId": controlTarget._ref,
    "remoteDatastore": select(
      kind == "control" && controlAction == "read" && _id == coalesce($iconId, ^.startingIcon._ref) =>
        controlTarget->{
          kind == "datastore" && archive._ref == $id && (!defined(decryptPassword) || decryptPassword == "") => {
            datastoreContent[_type != "image" || defined(asset->_id)], information
          }
        }
    ),
    "encrypted": kind == "gate" || (kind in ["datastore", "survey"] && defined(decryptPassword) && decryptPassword != ""),
    kind == "datastore" && _id == coalesce($iconId, ^.startingIcon._ref)
      && ($decrypt || !defined(decryptPassword) || decryptPassword == "") => {
      datastoreContent[_type != "image" || defined(asset->_id)], information
    },
    $decrypt && kind in ["gate", "datastore", "survey"] && _id == coalesce($iconId, ^.startingIcon._ref) => {
      decryptPassword
    }
  }
}`);

export const stylesPath = '/archives.css';
export const archiveScripts = {
  travel: '/assets/archive-travel.js',
  options: '/assets/archive-options.js',
};
const entities: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value: string | null) {
  return (value ?? '').replace(/[&<>"']/g, (character) => entities[character] ?? character);
}

function renderDatastoreContent(icon: ArchiveIcon | DatastoreContent, images: ImageUrlBuilder) {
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

function page(title: string, content: string, { script, entry = '', overlay = '', terminal = false, theme, customPalette }: {
  script?: string;
  entry?: string;
  overlay?: string;
  terminal?: boolean;
  theme?: ReturnType<typeof resolveArchiveTheme>;
  customPalette?: Archive["customPalette"];
} = {}) {
  const layout = terminal ? ' archive-page--terminal' : script ? ' archive-page--immersive' : '';
  const paletteStyle = theme === 'custom' && customPalette
    ? archiveColorFields.flatMap(({ name, variable }) => {
        const color = customPalette[name];
        return typeof color === 'string' && archiveColorPattern.test(color) ? [`${variable}: ${color}`] : [];
      }).join('; ')
    : '';
  return `<!doctype html>
<html lang="en"${theme ? ` data-archive-theme="${theme}"` : ''}${paletteStyle ? ` style="${paletteStyle}"` : ''}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
  <title>${escapeHtml(title)} | Wireless Matrix Archives</title>
  <link rel="stylesheet" href="${stylesPath}">
</head>
<body>
  ${script || terminal ? '' : '<header><a href="/">Wireless Matrix Archives</a></header>'}
  <main class="archive-page${layout}"${entry ? ' data-archive-entry-pending' : ''}>${content}</main>
  ${entry}${overlay}
  ${script ? `<script type="module" src="${escapeHtml(script)}"${entry ? ` onerror="document.querySelector('[data-archive-entry-pending]')?.removeAttribute('data-archive-entry-pending')"` : ''}></script>` : ''}
</body>
</html>`;
}

function renderArchiveJump(extraClass = '') {
  return `<div class="archive-entry-jump${extraClass}" aria-hidden="true">
    <canvas></canvas>
    <div class="archive-entry-glow"></div>
  </div>`;
}

function renderArchiveEntry(title: string) {
  const blockCount = 24;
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
      <div class="archive-entry-progress" style="--boot-block-count: ${blockCount}">${'<span></span>'.repeat(blockCount)}</div>
    </div>
    ${renderArchiveJump()}
    <form method="dialog"><button type="submit" autofocus aria-label="Skip intro">Skip</button></form>
  </dialog>`;
}

function renderJackOutConfirmation() {
  return `<dialog id="archive-jack-out" class="archive-jack-out-confirmation" aria-labelledby="archive-jack-out-title" aria-describedby="archive-jack-out-description">
    <h2 id="archive-jack-out-title">Terminate your simsense link?</h2>
    <p id="archive-jack-out-description">Your persona will disconnect from the host.</p>
    <form method="dialog">
      <button type="submit" value="cancel" autofocus>[ Cancel ]</button>
      <button type="submit" value="jack-out">[ Jack out ]</button>
    </form>
  </dialog>`;
}

function renderArchiveExit() {
  return `<dialog class="archive-exit" aria-label="Disconnecting from archive">
    <div class="archive-exit-screen" aria-hidden="true">
      <p class="archive-exit-command">C:\\MATRIX&gt; JACKOUT.EXE</p>
      <p class="archive-exit-diagnostic"><span data-exit-line>&gt; CLOSING PERSONA SESSION</span> <span data-exit-result>[OK]</span></p>
      <p class="archive-exit-diagnostic"><span data-exit-line>&gt; RELEASING SIMSENSE LINK</span> <span data-exit-result>[OK]</span></p>
      <p class="archive-exit-diagnostic"><span data-exit-line>&gt; MATRIX CARRIER</span> <span data-exit-result>[LOST]</span></p>
      <p class="archive-exit-countdown">DISCONNECT IN <span>3</span><span>2</span><span>1</span></p>
      <p class="archive-exit-offline">LINK OFFLINE</p>
    </div>
    <div class="archive-exit-flash" aria-hidden="true"></div>
    <form method="dialog"><button type="submit" autofocus aria-label="Skip shutdown">Skip</button></form>
  </dialog>`;
}

const archiveOptionsButton = `<button type="button" class="archive-options-trigger" aria-haspopup="dialog" aria-controls="archive-options">[ Options ]</button>`;

function renderArchiveOptions() {
  return `<dialog id="archive-options" class="archive-options" aria-labelledby="archive-options-title">
      <h2 id="archive-options-title">Options</h2>
      <fieldset id="archive-animation-options">
        <legend>Animations</legend>
        <label><input type="radio" name="archive-motion" value="off"> Off <small>Static visuals</small></label>
        <label><input type="radio" name="archive-motion" value="reduced"> Reduced <small>Rotations and glow, instant camera transitions</small></label>
        <label><input type="radio" name="archive-motion" value="smooth"> Smooth <small>Gentle camera travel and terminal intro</small></label>
        <label><input type="radio" name="archive-motion" value="full"> Full <small>All effects and camera animations</small></label>
      </fieldset>
      <form method="dialog"><button type="submit">[ Done ]</button></form>
    </dialog>`;
}

function renderArchiveIndex(archivesBySlug: ArchivesBySlug, script: string, name = '', error?: string) {
  const links = Array.from(archivesBySlug, ([slug, [archive, duplicate]]) =>
    duplicate || archive.visibility === 'private' ? '' : `<li><a href="/${slug}"><span aria-hidden="true">&gt; </span>${escapeHtml(archive.title)}</a></li>`,
  ).join('');

  return page('Archives', `
    <h1>Wireless Matrix Archives</h1>
    <p>Browse the public directory to jack into a node network and see what was left in its datastores.</p>
    <section class="archive-terminal-section" aria-labelledby="public-archives">
      <h2 id="public-archives">Public directory</h2>
      ${links ? `<ul class="archive-list">${links}</ul>` : '<p>No public archives are available.</p>'}
    </section>
    <form action="/" method="get" class="archive-terminal-section archive-lookup">
      <label for="archive-name">Archive name</label>
      <p id="archive-lookup-hint">To connect to an unlisted archive, enter the name you were given.</p>
      <div class="archive-lookup-row">
        <span class="archive-lookup-prompt" aria-hidden="true">CONNECT&gt;</span>
        <input id="archive-name" name="name" type="text" value="${escapeHtml(name)}" required autocomplete="off" spellcheck="false" aria-describedby="archive-lookup-hint${error ? ' archive-lookup-error' : ''}"${error ? ' aria-invalid="true"' : ''}>
        <button type="submit">[ Connect ]</button>
      </div>
      ${error ? `<p id="archive-lookup-error" role="alert">${escapeHtml(error)}</p>` : ''}
    </form>
    ${archiveOptionsButton}
  `, { terminal: true, script, overlay: renderArchiveOptions() });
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

function positionAttributes(sceneIcon: SceneIcon, watched: boolean) {
  const { icon, world } = sceneIcon;
  return `data-icon="${escapeHtml(icon._id)}" data-world-x="${world.x}" data-world-y="${world.y}"${icon.kind === 'portal' ? ' data-portal' : ''}${watched ? ' data-ice-watched aria-description="Watched by I.C.E."' : ''} style="${inlineStyle(iconProperties(sceneIcon))}"`;
}

function renderConnection(from: SceneIcon, to: SceneIcon, appearance?: 'secondary' | 'blocked') {
  return `<span class="graph-connection${appearance ? ` graph-connection--${appearance}` : ''}" aria-hidden="true"
    data-from="${escapeHtml(from.icon._id)}" data-to="${escapeHtml(to.icon._id)}"
    ${appearance === 'blocked' ? 'data-gate-edge' : ''}
    style="${inlineStyle(connectionProperties(from, to))}"></span>`;
}

function renderSymbol(icon: Pick<ArchiveIcon, 'kind' | 'encrypted'>) {
  const kind = icon.kind ?? 'junction';
  const badge = (kind === 'datastore' || kind === 'survey') && icon.encrypted ? '<span class="graph-lock"></span>' : '';
  const artwork = kind === 'portal' ? portalArtwork
    : kind === 'survey' ? surveyArtwork
    : kind === 'control' ? controlArtwork : '';
  return `<span class="graph-symbol graph-symbol--${kind}" aria-hidden="true">${badge}${artwork}</span>`;
}

function renderSurveyLegend(icons: Archive['icons']) {
  const presentKinds = new Set(icons.map(({ kind }) => kind ?? 'junction'));
  const kinds = [
    ['junction', 'Junction'],
    ['datastore', 'Datastore'],
    ['gate', 'Gate'],
    ['iceSpawner', 'Security Node'],
    ['portal', 'Portal'],
    ['survey', 'Survey'],
    ['control', 'Control Node'],
  ] as const;
  const portal = projectPortal({ pitch: 0.9, heading: 0 }, 0);
  const portalSample = `<svg class="survey-legend-portal" viewBox="0 -3 64 43" aria-hidden="true">
    <path d="${portal.well}"/><path d="${portal.strands}"/>
  </svg>`;
  const entries = kinds.filter(([kind]) => presentKinds.has(kind)).map(([kind, label]) => `<li data-survey-kind="${kind}" hidden>
    <span class="survey-legend-icon">${kind === 'portal' ? portalSample : renderSymbol({ kind, encrypted: false })}</span>
    ${label}
  </li>`).join('');
  return `<div id="survey-legend" class="survey-legend" aria-label="Map legend" role="region" hidden>
    <h3>Icon types</h3>
    <ul class="survey-legend-icons">${entries}</ul>
    <h3>Map status</h3>
    <ul class="survey-legend-status">
      <li class="survey-key-current">Current icon</li>
      <li class="survey-key-visited">Visited</li>
      <li class="survey-key-revealed">Revealed</li>
      <li class="survey-key-locked">Locked gate</li>
      <li><span class="graph-lock survey-lock" aria-hidden="true"></span>Encrypted</li>
      <li><span class="survey-watch-eye" aria-hidden="true"></span>Watched</li>
    </ul>
  </div>`;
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

function renderControlPanel(icon: ArchiveIcon, icons: ArchiveIcon[], images: ImageUrlBuilder) {
  const actions = icon.controlActions ?? (icon.controlCommands ?? [{
    action: icon.controlAction, targetId: icon.controlTargetId, label: null,
    description: null, remoteDatastore: icon.remoteDatastore,
  }]).map(({ label, description, ...command }) => ({
    label: label || controlActions.find(({ value }) => value === command.action)?.title || null,
    description,
    response: null,
    commands: [command],
  }));

  const entries = actions.flatMap(({ label, description, response, commands }) => {
    const results = commands?.map(({ action, targetId, remoteDatastore }) => {
      const command = controlActions.find(({ value }) => value === action);
      const target = command && icons.find(({ _id, kind }) => _id === targetId && kind === command.targetKind);
      if (!command || !target) {
        return '<li data-control-error><p>Control link unavailable.</p></li>';
      }
      const reader = command.value === 'read'
        ? `<div class="icon-information control-reader" hidden>${target.encrypted ? ''
          : renderDatastoreContent(remoteDatastore ?? {}, images)}</div>`
        : '';
      return `<li data-control-command="${command.value}" data-control-target="${escapeHtml(target._id)}"
        ${target.encrypted && command.value === 'read' ? ' data-control-encrypted' : ''}>
        <p><strong>${escapeHtml(target.title ?? 'Unnamed icon')}</strong></p>
        <p class="control-status"></p>
        ${reader}
      </li>`;
    }) ?? [];

    if (!label?.trim() || !results.length) return [];
    const reply = response?.trim();
    return [`<li class="control-action">
      ${description?.trim() ? `<p class="control-description">${escapeHtml(description)}</p>` : ''}
      <button type="button" data-control-run><span class="control-prompt" aria-hidden="true">&gt;</span>${escapeHtml(label)}</button>
      ${reply ? `<div class="control-response" data-response="${escapeHtml(reply)}">
        <p data-control-output aria-hidden="true" hidden></p>
        <p class="control-announcement" role="status"></p>
      </div>` : ''}
      <ul class="control-results" role="list" aria-live="polite"${reply ? ' data-control-custom-response' : ''} hidden>${results.join('')}</ul>
    </li>`];
  });

  return `<dialog class="datastore-window control-console" id="control-window" aria-labelledby="control-title">
    <form class="control-header" method="dialog">
      <h2 id="control-title">${escapeHtml(icon.title)}</h2>
      <button type="submit" aria-label="Close control console" autofocus>[ Close ]</button>
    </form>
    ${entries.length ? `<ul class="control-panel" role="list">${entries.join('')}</ul>`
      : '<p class="control-empty">No control link available.</p>'}
  </dialog>`;
}

function renderArchive(archive: Archive, icon: ArchiveIcon, path: string, startingId: string | null, heading: number, approachId: string | null, script: string, images: ImageUrlBuilder, playEntry: boolean, debug: boolean, portalPath?: string) {
  const { connections, positions, nearbyIcons, distantIcons, camera } = projectArchive(archive, icon._id, startingId, heading);
  const current = { icon, world: camera.origin, ...projectIcon(camera.origin, camera) };
  const iceNetwork = archive.icons.some(({ kind }) => kind === 'iceSpawner')
    ? archive.icons.map(({ _id, title, kind, watched, watchRules, iceType, difficulty }) => {
      const watches = new Map(watched.map((id) => [id, { id, arrival: 100, interaction: 0 }]));
      for (const { id, arrival, interaction } of watchRules) {
        if (id) watches.set(id, { id, arrival, interaction });
      }
      return {
        id: _id,
        point: positions.get(_id),
        neighbors: [...(connections.get(_id) ?? [])],
        gate: kind === 'gate',
        spawner: kind === 'iceSpawner' ? { title, watched: [...watches.values()], type: iceType, difficulty } : null,
      };
    })
    : null;
  const watchedIcons = new Set(iceNetwork?.flatMap(({ spawner }) => spawner?.watched.map(({ id }) => id) ?? []));

  function destinationHref(targetId: string) {
    const params = new URLSearchParams();
    if (debug) params.set('debug', '1');
    if (targetId !== startingId) params.set('icon', targetId);
    return params.size ? `${path}?${params}` : path;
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
      <div class="graph-position" ${positionAttributes(neighbor, watchedIcons.has(neighbor.icon._id))}>
        <span class="graph-pad" aria-hidden="true"></span>
        ${neighbor.icon.kind === 'gate' ? `
          <div class="graph-icon">
            <div class="graph-label graph-gate-label">
              <button type="button" class="graph-gate-lock graph-enter-action" aria-label="Lock ${title}" aria-haspopup="dialog" aria-controls="gate-lock-window" hidden><span class="graph-action-eye" aria-hidden="true"></span><span class="graph-enter-action-text">Lock</span></button>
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
    <div class="graph-position graph-position--distant" ${positionAttributes(destination, watchedIcons.has(destination.icon._id))}
      role="img" aria-label="Distant icon">
      <span class="graph-pad" aria-hidden="true"></span>
      <span class="graph-icon graph-distant" aria-hidden="true">
        ${watchedIcons.has(destination.icon._id) ? '<span class="graph-label graph-watched-distant"></span>' : ''}
        ${['gate', 'iceSpawner', 'portal', 'survey', 'control'].includes(destination.icon.kind ?? '') ? renderSymbol(destination.icon) : '<span class="graph-symbol graph-symbol--junction"></span>'}
      </span>
    </div>
  `).join('');

  const datastore = icon.kind === 'datastore';
  const survey = icon.kind === 'survey';
  const portal = icon.kind === 'portal';
  const control = icon.kind === 'control';
  const surveyNetwork = archive.icons.some(({ kind }) => kind === 'survey')
    ? archive.icons.map(node => ({
      id: node._id,
      title: node.title ?? 'Unnamed icon',
      kind: node.kind ?? 'junction',
      encrypted: node.encrypted,
      point: positions.get(node._id),
      neighbors: [...(connections.get(node._id) ?? [])],
      watched: watchedIcons.has(node._id),
    }))
    : null;
  const actionLabel = portal ? 'Descend' : icon.encrypted ? 'Decrypt' : survey ? 'Display Map' : control ? 'Open Console' : 'Enter';
  const controls = icon.encrypted ? 'aria-haspopup="dialog" aria-controls="decrypt-window"'
    : survey ? 'aria-controls="survey-controls" aria-expanded="false"'
    : `aria-haspopup="dialog" aria-controls="${control ? 'control-window' : 'datastore-window'}"`;
  const actionAttributes = portal ? `data-portal-destination="${escapeHtml(portalPath ?? null)}"` : controls;
  return page(archive.title ?? 'Archive', `
    <div class="dungeon-heading">
      <h1>${escapeHtml(archive.title)}</h1>
      <div class="dungeon-actions">
        ${archiveOptionsButton}
        <a class="archive-disconnect" href="/" aria-haspopup="dialog" aria-controls="archive-jack-out">[ Jack out ]</a>
      </div>
    </div>
    <section class="archive-graph" aria-label="Local archive graph" tabindex="0" data-camera="${escapeHtml(JSON.stringify(camera))}" data-starting-icon="${escapeHtml(startingId)}"${surveyNetwork ? ` data-survey-network="${escapeHtml(JSON.stringify(surveyNetwork))}"` : ''}${iceNetwork ? ` data-ice-network="${escapeHtml(JSON.stringify(iceNetwork))}"` : ''}>
      <canvas class="graph-floor" aria-hidden="true"></canvas>
      <div class="graph-world">
        <div class="graph-position graph-position--current" ${positionAttributes(current, watchedIcons.has(icon._id))}>
          <span class="graph-pad" aria-hidden="true"></span>
          <div class="graph-icon graph-current" aria-current="location">
            ${icon.encrypted || datastore || portal || survey || control ? `
              <h2 class="graph-icon-heading" id="icon-title" tabindex="-1">
                <button type="button" class="graph-enter${icon.encrypted ? ' graph-decrypt' : ''}" ${icon.kind === 'gate' ? 'data-gate-trigger' : ''} ${actionAttributes}>
                  <span class="graph-label">
                    <span class="graph-enter-action"><span class="graph-action-eye" aria-hidden="true"></span><span class="graph-enter-action-text">${actionLabel}</span></span>
                    <span class="graph-label-text">${escapeHtml(icon.title)}</span>
                  </span>
                  ${renderSymbol(icon)}
                </button>
              </h2>` : `
                <h2 class="graph-label" id="icon-title" tabindex="-1">${escapeHtml(icon.title)}</h2>
                ${renderSymbol(icon)}`}
          </div>
        </div>
        ${nearLinks}
        ${nearMarkup}
        ${distantMarkup}
      </div>
      ${survey ? `
        <section id="survey-controls" class="survey-controls" aria-label="Survey map controls" hidden
          data-mode="${escapeHtml(icon.surveyMode)}" data-targets="${escapeHtml(JSON.stringify(icon.surveyTargets))}">
          ${renderSurveyLegend(archive.icons)}
          <div class="survey-map-tools">
            <p id="survey-pan-hint">Drag or use arrow keys to pan.</p>
            <button type="button" data-survey-zoom="out" aria-label="Zoom out">−</button>
            <button type="button" data-survey-zoom="in" aria-label="Zoom in">+</button>
            <button type="button" data-survey-zoom="reset">Fit map</button>
            <button type="button" aria-controls="survey-legend" aria-expanded="false" data-survey-legend>Show legend</button>
            <button type="button" data-survey-close>Close map</button>
          </div>
        </section>` : ''}
      ${nearbyIcons.length ? '' : '<p class="graph-empty">No connections from this icon.</p>'}
      ${portal ? `
        <p class="graph-action-status" role="status"></p>
        ${renderArchiveJump(' graph-portal-jump')}
        <button type="button" class="graph-portal-skip" hidden aria-label="Skip animation">Skip</button>` : ''}
      ${iceNetwork ? `
        <div class="graph-ice-hud">
          <p class="graph-ice-status" role="status"></p>
          <div class="graph-ice-readouts" hidden>
            <p id="ice-tallies-label">Security tallies</p>
            <ul class="graph-ice-tallies" role="list" aria-labelledby="ice-tallies-label" aria-live="polite" tabindex="0"></ul>
          </div>
        </div>` : ''}
    </section>
    ${iceNetwork?.some(({ spawner }) => spawner?.type === 'white') ? `
      <dialog class="datastore-window" id="ice-combat" aria-labelledby="ice-combat-title" aria-describedby="ice-combat-rules ice-program-rules">
        <div class="datastore-titlebar"><h2 id="ice-combat-title">WHITE I.C.E. INTERCEPT</h2></div>
        <div class="ice-combat">
          <p id="ice-combat-rules">Drop I.C.E. integrity to zero before yours runs out. On a tie, both sides take 1 damage.</p>
          <p id="ice-program-rules">Hack disrupts Analyze. Stealth evades Hack. Analyze exposes Stealth.</p>
          <div class="ice-combat-integrity">
            <div class="ice-integrity" data-integrity="decker">
              <span id="decker-integrity-label">Your integrity</span>
              <span class="ice-integrity-value" aria-hidden="true"></span>
              <meter aria-labelledby="decker-integrity-label" min="0"></meter>
            </div>
            <div class="ice-integrity" data-integrity="ice">
              <span id="ice-integrity-label">I.C.E. integrity</span>
              <span class="ice-integrity-value" aria-hidden="true"></span>
              <meter aria-labelledby="ice-integrity-label" min="0"></meter>
            </div>
          </div>
          <p class="ice-combat-feedback" role="status"></p>
          <div class="ice-combat-choices">
            ${icePrograms.map((program) => `<button type="button" data-ice-move="${program}">${program}</button>`).join('')}
          </div>
          <form method="dialog"><button class="ice-combat-finish" type="submit">Jack out</button></form>
        </div>
      </dialog>` : ''}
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
    ${control ? renderControlPanel(icon, archive.icons, images) : ''}
    ${datastore ? `
      <dialog class="datastore-window" id="datastore-window" aria-labelledby="datastore-title">
        <form class="datastore-titlebar" method="dialog">
          <h2 id="datastore-title">${escapeHtml(icon.title)}</h2>
          <button type="submit" class="datastore-close" aria-label="Close datastore" autofocus>&times;</button>
        </form>
        <div class="icon-information">${icon.encrypted ? '' : renderDatastoreContent(icon, images)}</div>
      </dialog>` : ''}
  `, {
    script,
    theme: resolveArchiveTheme(archive.theme),
    customPalette: archive.customPalette,
    entry: playEntry ? renderArchiveEntry(archive.title ?? 'Archive') : '',
    overlay: `${renderArchiveExit()}${renderJackOutConfirmation()}${renderArchiveOptions()}`,
  });
}

type ArchiveRequest = Pick<Request, 'url' | 'method' | 'headers'> & { body: ReadableStream<Uint8Array> | null };

function cameFromLandingPage(headers: Headers, url: URL) {
  const referer = headers.get('referer');
  if (headers.get('sec-fetch-mode') !== 'navigate' || !referer || !URL.canParse(referer)) return false;
  const source = new URL(referer);
  return source.host === url.host && source.pathname === '/';
}

async function readGamePassword(request: ArchiveRequest) {
  if (!request.body || request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let form = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 4096) return null;
      form += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  const fields = new URLSearchParams(form + decoder.decode());
  const password = fields.get('code') ?? fields.get('password');
  return password && password.length <= 128 ? password : null;
}

function redirect(location: string) {
  return new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store' } });
}

export function createArchiveHandler(client: SanityClient | null, script: string, { allowDebug = false, optionsScript }: { allowDebug?: boolean; optionsScript: string }) {
  return async function archives(request: ArchiveRequest): Promise<Response | undefined> {
    const url = new URL(request.url);
    const segment = url.pathname.slice(1).replace(/\/$/, '');
    const slug = validateArchiveSlug(segment) === true ? segment : undefined;
    if (!slug && url.pathname !== '/') return;

    const decrypt = request.method === 'POST' && Boolean(slug);
    if (request.method !== 'GET' && request.method !== 'HEAD' && !decrypt) {
      return new Response(null, { status: 405, headers: { Allow: slug ? 'GET, HEAD, POST' : 'GET, HEAD' } });
    }

    const debug = allowDebug && url.searchParams.get('debug') === '1'
      && /^(?:localhost|127\.0\.0\.1|\[::1\])$/i.test(url.hostname);
    const traveling = request.method === 'GET' && request.headers.get('x-archive-travel') === '1'
      && request.headers.get('sec-fetch-mode') !== 'navigate';
    const scrubIcon = !traveling && !debug && url.searchParams.has('icon');
    const scrubDebug = !debug && url.searchParams.has('debug');
    const direction = url.searchParams.get('dir');
    const degrees = direction !== null && /^-?\d{1,3}$/.test(direction) ? Number(direction) : NaN;
    const validDirection = Math.abs(degrees) <= 180;
    const scrubDirection = direction !== null && ((!traveling && !debug) || !validDirection);
    if (!decrypt && slug && (scrubIcon || scrubDebug || scrubDirection || url.searchParams.has('from'))) {
      url.searchParams.delete('from');
      if (scrubIcon) url.searchParams.delete('icon');
      if (scrubDebug) url.searchParams.delete('debug');
      if (scrubDirection) url.searchParams.delete('dir');
      return redirect(url.pathname + url.search);
    }

    function send(status: number, body: string, contentType = 'text/html') {
      return new Response(request.method === 'HEAD' || status === 204 ? null : body, {
        status,
        headers: {
          'Content-Type': `${contentType}; charset=utf-8`,
          'Cache-Control': 'no-store',
        },
      });
    }

    function showMessage(status: number, message: string, title = 'Archives') {
      return send(status, page(title, `
        <div class="dungeon-heading"><h1>${escapeHtml(title)}</h1></div>
        <p>${message}</p>
      `));
    }

    try {
      if (!client) return showMessage(503, 'The Sanity connection is missing.');
      const password = decrypt ? await readGamePassword(request) : null;
      if (decrypt && !password) return send(400, 'Enter an access code.', 'text/plain');

      const entries = await client.fetch(archiveIndexQuery);
      const archivesBySlug: ArchivesBySlug = new Map();
      for (const entry of entries) {
        const archiveSlugValue = entry.slug ?? toArchiveSlug(entry.title);
        if (validateArchiveSlug(archiveSlugValue) !== true) continue;
        const matches = archivesBySlug.get(archiveSlugValue) ?? [];
        matches.push(entry);
        archivesBySlug.set(archiveSlugValue, matches);
      }

      if (!slug) {
        const name = url.searchParams.get('name');
        if (name === null) return send(200, renderArchiveIndex(archivesBySlug, optionsScript));

        const [match, duplicate] = findArchivesByName(archivesBySlug, name);
        if (!match) {
          const error = name.trim() ? 'No archive found with that name.' : 'Enter an archive name.';
          return send(404, renderArchiveIndex(archivesBySlug, optionsScript, name, error));
        }
        if (duplicate || (archivesBySlug.get(match)?.length ?? 0) > 1) {
          return send(409, renderArchiveIndex(archivesBySlug, optionsScript, name, 'More than one archive matches. Check the name you were given.'));
        }
        return redirect(`/${match}`);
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
      const approach = request.headers.get('x-archive-approach');
      const images = createImageUrlBuilder(client);
      if (decrypt) {
        if (!icon.encrypted || !('decryptPassword' in icon) || password !== icon.decryptPassword) {
          return send(403, 'Incorrect access code.', 'text/plain');
        }
        return icon.kind === 'gate' || icon.kind === 'survey'
          ? send(204, '', 'text/plain')
          : send(200, renderDatastoreContent(icon, images));
      }
      const requestedHeading = traveling ? request.headers.get('x-archive-heading') : undefined;
      const travelHeading = typeof requestedHeading === 'string' ? Number(requestedHeading) : NaN;
      const heading = Math.abs(travelHeading) <= Math.PI
        ? travelHeading
        : validDirection ? degrees * Math.PI / 180 : 0;
      const path = `/${slug}`;
      const portalArchive = icon.kind === 'portal' && icon.portalArchiveId !== entry._id
        ? [...archivesBySlug].find(([, matches]) => matches.length === 1 && matches[0]._id === icon.portalArchiveId)
        : undefined;
      const portalPath = portalArchive ? `/${portalArchive[0]}${debug ? '?debug=1' : ''}` : undefined;
      const playEntry = !selectedId && cameFromLandingPage(request.headers, url);
      return send(200, renderArchive(archive, icon, path, startingId, heading, approach, script, images, playEntry, debug, portalPath));
    } catch (error) {
      console.error('Archive page failed', error);
      return showMessage(503, 'The archives are temporarily unavailable.');
    }
  };
}
