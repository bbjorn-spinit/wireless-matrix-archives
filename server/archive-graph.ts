import type { ArchiveQueryResult } from '../sanity.types.ts';
import { projectIcon, type ArchiveCamera, type GraphPoint } from '../src/archive-camera.ts';

type Archive = NonNullable<ArchiveQueryResult>;

function buildConnections(icons: Archive['icons']) {
  const connections = new Map(icons.map(({ _id }) => [_id, new Set<string>()]));
  for (const { _id, connections: targets } of icons) {
    for (const target of targets) {
      if (target === _id || !connections.has(target)) continue;
      connections.get(_id)?.add(target);
      connections.get(target)?.add(_id);
    }
  }
  return connections;
}

function layoutArchive(connections: Map<string, Set<string>>, startingId: string | null) {
  const positions = new Map<string, GraphPoint>();
  const placed = new Set<string>();
  const roots = [startingId, ...connections.keys()];

  for (const root of roots) {
    if (!root || placed.has(root)) continue;
    placed.add(root);
    let row = [{ id: root, parentX: 0 }];

    for (let depth = 0; row.length; depth += 1) {
      const center = row.reduce((sum, { parentX }) => sum + parentX, 0) / row.length;
      const nextRow: typeof row = [];

      for (const [index, { id }] of row.entries()) {
        const x = center + (index - (row.length - 1) / 2) * 0.9;
        positions.set(id, { x, y: depth });

        for (const target of connections.get(id) ?? []) {
          if (placed.has(target)) continue;
          placed.add(target);
          nextRow.push({ id: target, parentX: x });
        }
      }
      row = nextRow;
    }
  }

  return positions;
}

export function projectArchive(archive: Archive, currentId: string, startingId: string | null, fromId: string | null) {
  const connections = buildConnections(archive.icons);
  const positions = layoutArchive(connections, startingId);
  const origin = positions.get(currentId) ?? { x: 0, y: 0 };
  const neighborIds = connections.get(currentId) ?? new Set<string>();
  const neighbors = archive.icons.filter(({ _id }) => neighborIds.has(_id));
  const distant = archive.icons.filter(({ _id }) =>
    _id !== currentId && !neighborIds.has(_id)
    && neighbors.some((neighbor) => connections.get(neighbor._id)?.has(_id)),
  );
  const previous = fromId && neighborIds.has(fromId) ? positions.get(fromId) : undefined;
  const heading = previous ? Math.atan2(origin.x - previous.x, origin.y - previous.y) : 0;
  const camera: ArchiveCamera = { origin, heading };
  const place = (icon: Archive['icons'][number]) => {
    const world = positions.get(icon._id) ?? origin;
    return { icon, world, ...projectIcon(world, camera) };
  };

  return {
    connections,
    positions,
    nearbyIcons: neighbors.map(place),
    distantIcons: distant.map(place),
    camera,
  };
}
