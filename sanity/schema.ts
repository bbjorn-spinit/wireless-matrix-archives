import { ArchiveIcon } from '@sanity/icons/Archive';
import { DocumentTextIcon } from '@sanity/icons/DocumentText';
import { createElement } from 'react';
import { defineArrayMember, defineField, defineType, getPublishedId, isReference, set, type StringInputProps } from 'sanity';
import { archiveSlugPattern, toArchiveSlug } from '../src/archive-slug.ts';
import { nodes } from '../src/rimfrost.ts';

export const artifact = defineType({
  name: 'artifact',
  title: 'Node content',
  type: 'document',
  icon: DocumentTextIcon,
  fields: [
    defineField({
      name: 'title',
      type: 'string',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'node',
      title: 'Discovery location',
      type: 'string',
      options: { list: nodes.map(({ id, title }) => ({ title, value: id })) },
      description: 'The player can find this artifact after opening this node.',
      validation: (rule) => rule.required().custom((value) =>
        !value || nodes.some(({ id }) => id === value) || 'Choose a RIMFROST node.',
      ),
    }),
    defineField({
      name: 'body',
      title: 'Text',
      type: 'text',
    }),
    defineField({
      name: 'image',
      type: 'image',
      fields: [
        defineField({
          name: 'alt',
          title: 'Image description',
          type: 'string',
          validation: (rule) => rule.required(),
        }),
      ],
    }),
  ],
  validation: (rule) => rule.custom((value) => {
    const body = value?.body;
    const image = value?.image;
    const hasText = typeof body === 'string' && body.trim().length > 0;
    const hasImage = typeof image === 'object' && image !== null && 'asset' in image && isReference(image.asset);
    return hasText || hasImage || 'Add text or an image.';
  }),
});

function ArchiveVisibilityCheckbox({ value, readOnly, elementProps, onChange }: StringInputProps) {
  return createElement('input', {
    ...elementProps,
    type: 'checkbox',
    value: 'private',
    checked: value === 'private',
    disabled: readOnly,
    onChange: (event) => onChange(set(event.currentTarget.checked ? 'private' : 'public')),
  });
}

export const archive = defineType({
  name: 'archive',
  title: 'Archive',
  type: 'document',
  icon: ArchiveIcon,
  initialValue: { visibility: 'public' },
  fields: [
    defineField({
      name: 'title',
      title: 'Archive name',
      type: 'string',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'slug',
      title: 'Slug',
      type: 'slug',
      description: 'The address used to open this archive, such as /rimfrost.',
      options: { source: 'title', slugify: toArchiveSlug },
      validation: (rule) => rule.required().custom((slug) =>
        !slug || (typeof slug.current === 'string' && archiveSlugPattern.test(slug.current))
        || 'Use lowercase letters, numbers, and single hyphens.',
      ),
    }),
    defineField({
      name: 'visibility',
      title: 'Private (unlisted)',
      type: 'string',
      description: 'Hide this archive from the landing page. Players can still connect by name.',
      components: { input: ArchiveVisibilityCheckbox },
      options: {
        list: [
          { title: 'Public', value: 'public' },
          { title: 'Private (unlisted)', value: 'private' },
        ],
      },
    }),
    defineField({
      name: 'startingIcon',
      title: 'Starting icon',
      type: 'reference',
      to: [{ type: 'archiveNode' }],
      // A new archive can publish before its new icon, which references the archive.
      weak: true,
      description: 'The icon a player arrives at when entering this archive.',
      options: {
        filter: ({ document }) => ({
          filter: 'archive._ref == $archiveId',
          params: { archiveId: document?._id ? getPublishedId(document._id) : '' },
        }),
      },
      validation: (rule) => rule.required().warning('Select a starting icon once you have published an icon in this archive.'),
    }),
  ],
});

export const iconTypes = [
  { title: 'Datastore', value: 'datastore' },
  { title: 'Junction', value: 'junction' },
  { title: 'Gate', value: 'gate' },
  { title: 'Security Node', value: 'iceSpawner' },
  { title: 'Portal', value: 'portal' },
  { title: 'Survey', value: 'survey' },
];

export const archiveNode = defineType({
  name: 'archiveNode',
  title: 'Icon',
  type: 'document',
  icon: DocumentTextIcon,
  fields: [
    defineField({
      name: 'title',
      title: 'Icon name',
      type: 'string',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'archive',
      type: 'reference',
      to: [{ type: 'archive' }],
      hidden: true,
      readOnly: true,
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'kind',
      title: 'Icon type',
      type: 'string',
      options: { list: iconTypes, layout: 'radio' },
      validation: (rule) => rule.required().custom((value) =>
        !value || iconTypes.some((type) => type.value === value) || 'Choose an icon type.',
      ),
    }),
    defineField({
      name: 'iceTrigger',
      title: 'I.C.E. configuration',
      type: 'object',
      description: 'This node launches I.C.E. when its security tally reaches 100%.',
      hidden: ({ document }) => document?.kind !== 'iceSpawner',
      validation: (rule) => rule.custom((value, { document }) =>
        document?.kind !== 'iceSpawner' || Boolean(value) || 'Add at least one watched icon.',
      ),
      fields: [
        defineField({
          name: 'iceType',
          title: 'I.C.E. type',
          type: 'string',
          initialValue: 'black',
          options: { list: [{ title: 'Black', value: 'black' }, { title: 'White', value: 'white' }], layout: 'radio' },
        }),
        defineField({
          name: 'difficulty',
          type: 'string',
          initialValue: 'easy',
          hidden: ({ parent }) => parent?.iceType !== 'white',
          options: { list: [{ title: 'Easy', value: 'easy' }, { title: 'Medium', value: 'medium' }, { title: 'Hard', value: 'hard' }] },
        }),
        defineField({
          name: 'watchRules',
          title: 'Watched icons',
          type: 'array',
          of: [
            defineArrayMember({
              name: 'watchRule',
              title: 'Watched icon',
              type: 'object',
              icon: DocumentTextIcon,
              fields: [
                defineField({
                  name: 'icon',
                  type: 'reference',
                  to: [{ type: 'archiveNode' }],
                  options: {
                    filter: ({ document }) => ({
                      filter: 'archive._ref == $archiveId',
                      params: { archiveId: isReference(document?.archive) ? document.archive._ref : '' },
                    }),
                  },
                  validation: (rule) => rule.required(),
                }),
                defineField({
                  name: 'arrival',
                  title: 'On arrival (%)',
                  type: 'number',
                  initialValue: 100,
                  validation: (rule) => rule.required().integer().min(0).max(100),
                }),
                defineField({
                  name: 'interaction',
                  title: 'On interaction (%)',
                  type: 'number',
                  initialValue: 0,
                  validation: (rule) => rule.required().integer().min(0).max(100),
                }),
              ],
              preview: {
                select: { title: 'icon.title', arrival: 'arrival', interaction: 'interaction' },
                prepare: ({ title, arrival, interaction }) => ({
                  title: title ?? 'Watched icon',
                  subtitle: `${arrival ?? 100}% on arrival · ${interaction ?? 0}% on interaction`,
                }),
              },
            }),
          ],
          validation: (rule) => rule.custom((value, { parent, document }) => {
            if (document?.kind !== 'iceSpawner') return true;
            const legacy = parent as { watchedIcons?: unknown[] } | undefined;
            if (!value?.length && !legacy?.watchedIcons?.length) return 'Add at least one watched icon.';
            const ids = value?.flatMap((watch) => {
              const icon = (watch as { icon?: unknown }).icon;
              return isReference(icon) ? [icon._ref] : [];
            }) ?? [];
            return new Set(ids).size === ids.length || 'Add each icon only once.';
          }),
        }),
        defineField({
          name: 'watchedIcons',
          title: 'Existing watched icons',
          description: 'These add 100% on arrival. Add the same icon above to customize its percentages.',
          type: 'array',
          hidden: ({ value }) => !Array.isArray(value) || !value.length,
          of: [defineArrayMember({ type: 'reference', to: [{ type: 'archiveNode' }] })],
        }),
      ],
    }),
    defineField({
      name: 'portalArchive',
      title: 'Destination archive',
      type: 'reference',
      to: [{ type: 'archive' }],
      description: 'Players arrive at the destination archive’s starting icon.',
      hidden: ({ document }) => document?.kind !== 'portal',
      options: {
        filter: ({ document }) => {
          const id = isReference(document?.archive) ? document.archive._ref : '';
          return {
            filter: '!(_id in $currentArchiveIds)',
            params: { currentArchiveIds: [id, `drafts.${id}`] },
          };
        },
      },
      validation: (rule) => rule.custom((value, { document }) =>
        document?.kind !== 'portal' || isReference(value) || 'Select a destination archive.',
      ),
    }),
    defineField({
      name: 'surveyMode',
      title: 'Reveal mode',
      type: 'string',
      hidden: ({ document }) => document?.kind !== 'survey',
      options: {
        layout: 'radio',
        list: [
          { title: 'Selected icons', value: 'selected' },
          { title: 'Entire archive', value: 'all' },
          { title: 'Reachable icons', value: 'reachable' },
        ],
      },
      validation: (rule) => rule.custom((value, { document }) =>
        document?.kind !== 'survey' || value === 'selected' || value === 'all' || value === 'reachable' || 'Choose a reveal mode.',
      ),
    }),
    defineField({
      name: 'surveyTargets',
      title: 'Icons to reveal',
      type: 'array',
      hidden: ({ document }) => document?.kind !== 'survey' || document.surveyMode !== 'selected',
      of: [defineArrayMember({
        type: 'reference',
        to: [{ type: 'archiveNode' }],
        options: {
          filter: ({ document }) => ({
            filter: 'archive._ref == $archiveId',
            params: { archiveId: isReference(document?.archive) ? document.archive._ref : '' },
          }),
        },
      })],
      validation: (rule) => rule.unique().custom((value, { document }) =>
        document?.kind !== 'survey' || document.surveyMode !== 'selected' || Boolean(value?.length) || 'Select at least one icon.',
      ),
    }),
    defineField({
      name: 'decryptPassword',
      title: 'Decrypt password',
      type: 'string',
      description: 'Case-sensitive. Leave blank to make a datastore or survey accessible without a password. Use an in-game password because published Sanity fields are public.',
      hidden: ({ document }) => document?.kind !== 'gate' && document?.kind !== 'datastore' && document?.kind !== 'survey',
      validation: (rule) => rule.custom((value, { document }) => {
        const kind = document?.kind;
        if (kind !== 'gate' && ((kind !== 'datastore' && kind !== 'survey') || !value)) return true;
        return (typeof value === 'string' && value.trim().length > 0 && value.length <= 128)
          || 'Enter a password of up to 128 characters.';
      }),
    }),
    defineField({
      name: 'datastoreContent',
      title: 'Information',
      type: 'array',
      of: [
        defineArrayMember({
          type: 'block',
          styles: [
            { title: 'Normal', value: 'normal' },
            { title: 'Heading', value: 'h3' },
            { title: 'Subheading', value: 'h4' },
            { title: 'Quote', value: 'blockquote' },
          ],
        }),
        defineArrayMember({
          type: 'image',
          options: { hotspot: true },
          validation: (rule) => rule.required().assetRequired(),
          fields: [
            defineField({
              name: 'alt',
              title: 'Image description',
              type: 'string',
              validation: (rule) => rule.required().min(1),
            }),
            defineField({
              name: 'caption',
              type: 'string',
            }),
          ],
        }),
      ],
      hidden: ({ document }) => document?.kind !== 'datastore',
      validation: (rule) => rule.custom((value, { document }) => {
        if (document?.kind !== 'datastore') return true;
        if (!value?.length && typeof document.information === 'string' && document.information.trim()) return true;
        const hasContent = value?.some((block) => {
          if (!block || typeof block !== 'object') return false;
          if ('_type' in block && block._type === 'image') return 'asset' in block && isReference(block.asset);
          if (!('children' in block) || !Array.isArray(block.children)) return false;
          return block.children.some((child) =>
            child?._type === 'span' && typeof child.text === 'string' && child.text.trim(),
          );
        });
        return hasContent || 'Add text or a picture to this datastore.';
      }),
    }),
    defineField({
      name: 'information',
      title: 'Original plain text',
      type: 'text',
      description: 'This text is shown in the archive until you add rich text above. Copy it into Information to format it.',
      readOnly: true,
      hidden: ({ document }) => document?.kind !== 'datastore' || !document.information,
    }),
    defineField({
      name: 'connections',
      type: 'array',
      description: 'Connections go both ways. Add each connection at one end.',
      of: [
        defineArrayMember({
          type: 'reference',
          to: [{ type: 'archiveNode' }],
          options: {
            filter: ({ document }) => {
              const archive = document?.archive;
              const iconId = document?._id ? getPublishedId(document._id) : undefined;

              return {
                filter: 'archive._ref == $archiveId && !(_id in $currentIconIds)',
                params: {
                  archiveId: isReference(archive) ? archive._ref : '',
                  currentIconIds: iconId ? [iconId, `drafts.${iconId}`] : [],
                },
              };
            },
          },
        }),
      ],
      validation: (rule) => rule.unique(),
    }),
  ],
});
