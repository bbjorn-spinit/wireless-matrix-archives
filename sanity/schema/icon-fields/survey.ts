import { defineArrayMember, defineField, isReference } from "sanity";

export const surveyFields = [
  defineField({
    name: "surveyMode",
    title: "Reveal mode",
    type: "string",
    hidden: ({ document }) => document?.kind !== "survey",
    options: {
      layout: "radio",
      list: [
        { title: "Selected icons", value: "selected" },
        { title: "Entire archive", value: "all" },
        { title: "Reachable icons", value: "reachable" },
      ],
    },
    validation: (rule) =>
      rule.custom(
        (value, { document }) =>
          document?.kind !== "survey" ||
          value === "selected" ||
          value === "all" ||
          value === "reachable" ||
          "Choose a reveal mode.",
      ),
  }),
  defineField({
    name: "surveyTargets",
    title: "Icons to reveal",
    type: "array",
    hidden: ({ document }) =>
      document?.kind !== "survey" || document.surveyMode !== "selected",
    of: [
      defineArrayMember({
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
      }),
    ],
    validation: (rule) =>
      rule
        .unique()
        .custom(
          (value, { document }) =>
            document?.kind !== "survey" ||
            document.surveyMode !== "selected" ||
            Boolean(value?.length) ||
            "Select at least one icon.",
        ),
  }),
];
