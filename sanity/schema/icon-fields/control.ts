import { defineArrayMember, defineField, isReference } from "sanity";
import { controlActions } from "../../../src/archive/control/archive-control.ts";

const actionOptions = controlActions.map(({ title, value }) => ({ title, value }));

const controlCommand = defineArrayMember({
  name: "controlCommand",
  title: "Command",
  type: "object",
  fields: [
    defineField({
      name: "action",
      title: "Command",
      type: "string",
      options: { list: actionOptions },
      validation: (rule) => rule.required().custom((value) =>
        !value || controlActions.some((action) => action.value === value) || "Choose a command.",
      ),
    }),
    defineField({
      name: "target",
      title: "Target icon",
      type: "reference",
      to: [{ type: "archiveNode" }],
      description: "Destroy I.C.E. targets the unit belonging to the selected Security Node.",
      hidden: ({ parent }) => !parent?.action,
      options: {
        disableNew: true,
        filter: ({ document, parent }) => ({
          filter: "archive._ref == $archiveId && kind == $kind",
          params: {
            archiveId: isReference(document?.archive) ? document.archive._ref : "",
            kind: controlActions.find((action) =>
              action.value === (parent as { action?: string } | undefined)?.action,
            )?.targetKind ?? "",
          },
        }),
      },
      validation: (rule) => rule.required(),
    }),
    // Preserve labels and descriptions from older flat command lists.
    defineField({ name: "label", type: "string", hidden: true }),
    defineField({ name: "description", type: "text", hidden: true }),
  ],
  preview: {
    select: { action: "action", target: "target.title" },
    prepare: ({ action, target }) => ({
      title: controlActions.find(({ value }) => value === action)?.title || "Choose a command",
      subtitle: target,
    }),
  },
});

export const controlFields = [
  defineField({
    name: "controlActions",
    title: "Actions",
    type: "array",
    description: "Each action is one button. Its commands run from top to bottom.",
    hidden: ({ document }) => document?.kind !== "control",
    of: [
      defineArrayMember({
        name: "controlActionGroup",
        title: "Action",
        type: "object",
        fields: [
          defineField({
            name: "label",
            title: "Button label",
            type: "string",
            validation: (rule) => rule.required().custom((value) =>
              !value || Boolean(value.trim()) || "Enter a button label.",
            ),
          }),
          defineField({
            name: "description",
            title: "Player-facing description",
            type: "text",
            rows: 2,
          }),
          defineField({
            name: "response",
            title: "Console response",
            type: "text",
            rows: 3,
            description: "What the player sees after running this action. Leave blank for the default command output.",
          }),
          defineField({
            name: "commands",
            title: "Commands",
            type: "array",
            of: [controlCommand],
            validation: (rule) => rule.required().min(1),
          }),
        ],
        preview: {
          select: { title: "label", subtitle: "description" },
        },
      }),
    ],
    validation: (rule) => rule.custom((value, { document }) =>
      document?.kind !== "control" ||
      Boolean(value?.length) ||
      (value == null && (Array.isArray(document.controlCommands) && document.controlCommands.length > 0 ||
        isReference(document.controlTarget) && controlActions.some(({ value }) => value === document.controlAction))) ||
      "Add at least one action.",
    ),
  }),
  defineField({
    name: "controlCommands",
    type: "array",
    hidden: true,
    of: [controlCommand],
  }),
  defineField({
    name: "controlAction",
    type: "string",
    hidden: true,
    options: { list: actionOptions },
  }),
  defineField({
    name: "controlTarget",
    type: "reference",
    to: [{ type: "archiveNode" }],
    hidden: true,
  }),
];
