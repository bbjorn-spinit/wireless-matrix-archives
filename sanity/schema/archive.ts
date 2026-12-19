import { ArchiveIcon } from "@sanity/icons/Archive";
import { Checkbox } from "@sanity/ui";
import { createElement } from "react";
import {
  defineField,
  defineType,
  getPublishedId,
  set,
  type StringInputProps,
} from "sanity";
import {
  archiveSlugPattern,
  toArchiveSlug,
} from "../../src/archive/archive-slug.ts";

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

export const archive = defineType({
  name: "archive",
  title: "Archive",
  type: "document",
  icon: ArchiveIcon,
  initialValue: { visibility: "public" },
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
        rule
          .required()
          .custom(
            (slug) =>
              !slug ||
              (typeof slug.current === "string" &&
                archiveSlugPattern.test(slug.current)) ||
              "Use lowercase letters, numbers, and single hyphens.",
          ),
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
