import { getPublishedId } from 'sanity';
import type { StructureResolver } from 'sanity/structure';

import { iconTypes } from './schema/archive-node.ts';

export const archiveIconTemplates = iconTypes.map(({ title, value, icon }) => ({
  id: `${value}-in-archive`,
  title,
  icon,
  schemaType: 'archiveNode',
  parameters: [{ name: 'archiveId', type: 'string' }],
  value: ({ archiveId }: { archiveId: string }) => ({
    archive: { _type: 'reference', _ref: archiveId },
    kind: value,
  }),
}));

export const archiveStructure: StructureResolver = (S) => {
  return S.list().title('Content').items([
    S.listItem()
      .id('archives')
      .title('Archives')
      .child(
        S.documentTypeList('archive')
          .id('archives')
          .title('Archives')
          .apiVersion('v2025-02-19')
          // The default type filter routes create and edit to the icon-list child.
          .filter('_type == "archive"')
          .canHandleIntent(() => false)
          .child((id) => {
            const archiveId = getPublishedId(id);
            return S.documentList()
              .id('archive-icons')
              .title('Icons')
              .schemaType('archiveNode')
              .apiVersion('v2025-02-19')
              .filter('_type == "archiveNode" && archive._ref == $archiveId')
              .params({ archiveId })
              .menuItems([
                S.menuItem()
                  .title('Edit archive')
                  .intent({ type: 'edit', params: { id: archiveId, type: 'archive' } }),
              ])
              .initialValueTemplates(archiveIconTemplates.map(({ id }) =>
                S.initialValueTemplateItem(id, { archiveId }),
              ));
          })
          .initialValueTemplates([S.initialValueTemplateItem('archive')]),
      ),
  ]);
};
