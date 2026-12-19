import { DocumentTextIcon } from "@sanity/icons/DocumentText";
import { defineArrayMember, defineField, isReference } from "sanity";

export const iceTriggerField = defineField({
  name: "iceTrigger",
  title: "I.C.E. configuration",
  type: "object",
  description:
    "This node launches I.C.E. when its security tally reaches 100%.",
  hidden: ({ document }) => document?.kind !== "iceSpawner",
  validation: (rule) =>
    rule.custom(
      (value, { document }) =>
        document?.kind !== "iceSpawner" ||
        Boolean(value) ||
        "Add at least one watched icon.",
    ),
  fields: [
    defineField({
      name: "iceType",
      title: "I.C.E. type",
      type: "string",
      initialValue: "black",
      options: {
        list: [
          { title: "Black", value: "black" },
          { title: "White", value: "white" },
        ],
        layout: "radio",
      },
    }),
    defineField({
      name: "difficulty",
      type: "string",
      initialValue: "easy",
      hidden: ({ parent }) => parent?.iceType !== "white",
      options: {
        list: [
          { title: "Easy", value: "easy" },
          { title: "Medium", value: "medium" },
          { title: "Hard", value: "hard" },
        ],
      },
    }),
    defineField({
      name: "watchRules",
      title: "Watched icons",
      type: "array",
      of: [
        defineArrayMember({
          name: "watchRule",
          title: "Watched icon",
          type: "object",
          icon: DocumentTextIcon,
          fields: [
            defineField({
              name: "icon",
              type: "reference",
              to: [{ type: "archiveNode" }],
              options: {
                filter: ({ document }) => ({
                  filter: "archive._ref == $archiveId",
                  params: {
                    archiveId: isReference(document?.archive)
                      ? document.archive._ref
                      : "",
                  },
                }),
              },
              validation: (rule) => rule.required(),
            }),
            defineField({
              name: "arrival",
              title: "On arrival (%)",
              type: "number",
              initialValue: 100,
              validation: (rule) =>
                rule.required().integer().min(0).max(100),
            }),
            defineField({
              name: "interaction",
              title: "On interaction (%)",
              type: "number",
              initialValue: 0,
              validation: (rule) =>
                rule.required().integer().min(0).max(100),
            }),
          ],
          preview: {
            select: {
              title: "icon.title",
              arrival: "arrival",
              interaction: "interaction",
            },
            prepare: ({ title, arrival, interaction }) => ({
              title: title ?? "Watched icon",
              subtitle: `${arrival ?? 100}% on arrival · ${interaction ?? 0}% on interaction`,
            }),
          },
        }),
      ],
      validation: (rule) =>
        rule.custom((value, { parent, document }) => {
          if (document?.kind !== "iceSpawner") return true;
          const legacy = parent as { watchedIcons?: unknown[] } | undefined;
          if (!value?.length && !legacy?.watchedIcons?.length)
            return "Add at least one watched icon.";
          const ids =
            value?.flatMap((watch) => {
              const icon = (watch as { icon?: unknown }).icon;
              return isReference(icon) ? [icon._ref] : [];
            }) ?? [];
          return (
            new Set(ids).size === ids.length || "Add each icon only once."
          );
        }),
    }),
    defineField({
      name: "watchedIcons",
      title: "Existing watched icons",
      description:
        "These add 100% on arrival. Add the same icon above to customize its percentages.",
      type: "array",
      hidden: ({ value }) => !Array.isArray(value) || !value.length,
      of: [
        defineArrayMember({
          type: "reference",
          to: [{ type: "archiveNode" }],
        }),
      ],
    }),
  ],
});
