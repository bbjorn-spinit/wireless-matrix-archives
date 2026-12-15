import { DocumentTextIcon } from '@sanity/icons';
import { defineField, defineType } from 'sanity';
import { nodes } from '../src/rimfrost.js';

export const artifact = defineType({
  name: 'artifact',
  title: 'RIMFROST artifact',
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
  validation: (rule) => rule.custom((value) =>
    value?.body?.trim() || value?.image?.asset ? true : 'Add text or an image.',
  ),
});
