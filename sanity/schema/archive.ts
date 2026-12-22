import { ArchiveIcon } from "@sanity/icons/Archive";
import { Checkbox, Select, TextInput } from "@sanity/ui";
import { createElement } from "react";
import {
  defineField,
  defineType,
  getPublishedId,
  set,
  type StringInputProps,
} from "sanity";
import { archiveColorFields, archiveColorPattern, archiveThemes, defaultArchiveTheme, resolveArchiveTheme } from "../../src/archive/archive-theme.ts";
import { toArchiveSlug, validateArchiveSlug } from "../../src/archive/archive-slug.ts";

function ArchiveVisibilityCheckbox({
  value,
  readOnly,
  elementProps,
  onChange,
}: StringInputProps) {
  return createElement(Checkbox, {
    ...elementProps,
    value: "private",
    checked: value === "private",
    readOnly,
    onChange: (event) =>
      onChange(set(event.currentTarget.checked ? "private" : "public")),
  });
}

function ArchiveThemeSelect({
  value,
  readOnly,
  elementProps,
  onChange,
}: StringInputProps) {
  return createElement(
    Select,
    {
      ...elementProps,
      value: resolveArchiveTheme(value),
      readOnly,
      onChange: (event) => onChange(set(event.currentTarget.value)),
    },
    archiveThemes.map(({ title, value }) =>
      createElement("option", { key: value, value }, title),
    ),
  );
}

export const archive = defineType({
  name: "archive",
  title: "Archive",
  type: "document",
  icon: ArchiveIcon,
  initialValue: { visibility: "public", theme: defaultArchiveTheme },
  fields: [
    defineField({
      name: "title",
      title: "Archive name",
      type: "string",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "slug",
      title: "Slug",
      type: "slug",
      description: "The address used to open this archive, such as /rimfrost.",
      options: { source: "title", slugify: toArchiveSlug },
      validation: (rule) =>
        rule.required().custom((slug) => !slug || validateArchiveSlug(slug.current ?? "")),
    }),
    defineField({
      name: "visibility",
      title: "Private (unlisted)",
      type: "string",
      description:
        "Hide this archive from the landing page. Players can still connect by name.",
      components: { input: ArchiveVisibilityCheckbox },
      options: {
        list: [
          { title: "Public", value: "public" },
          { title: "Private (unlisted)", value: "private" },
        ],
      },
    }),
    defineField({
      name: "theme",
      title: "Theme",
      type: "string",
      description: "Palette players see when entering this archive. Defaults to Matrix Standard.",
      components: { input: ArchiveThemeSelect },
      options: { list: [...archiveThemes] },
    }),
    defineField({
      name: "customPalette",
      title: "Custom palette",
      type: "object",
      description: "The atmosphere tints the dark background and grid. Choose bright accents for routes and nodes.",
      hidden: ({ document }) => document?.theme !== "custom",
      fields: archiveColorFields.map(({ name, title, fallback }) =>
        defineField({
          name,
          title,
          type: "string",
          components: {
            input: ({ value, readOnly, elementProps, onChange }: StringInputProps) =>
              createElement(TextInput, {
                ...elementProps,
                type: "color",
                value: value && archiveColorPattern.test(value) ? value : fallback,
                readOnly,
                disabled: readOnly,
                onChange: (event) => onChange(set(event.currentTarget.value)),
              }),
          },
          validation: (rule) => rule.regex(archiveColorPattern, { name: "six-digit hex color" }),
        }),
      ),
    }),
    defineField({
      name: "startingIcon",
      title: "Starting icon",
      type: "reference",
      to: [{ type: "archiveNode" }],
      // A new archive can publish before its new icon, which references the archive.
      weak: true,
      description: "The icon a player arrives at when entering this archive.",
      options: {
        filter: ({ document }) => ({
          filter: "archive._ref == $archiveId",
          params: {
            archiveId: document?._id ? getPublishedId(document._id) : "",
          },
        }),
      },
      validation: (rule) =>
        rule
          .required()
          .warning(
            "Select a starting icon once you have published an icon in this archive.",
          ),
    }),
  ],
});
