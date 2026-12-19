import { CircleIcon } from "@sanity/icons/Circle";
import { ControlsIcon } from "@sanity/icons/Controls";
import { DatabaseIcon } from "@sanity/icons/Database";
import { DocumentTextIcon } from "@sanity/icons/DocumentText";
import { EnterIcon } from "@sanity/icons/Enter";
import { LockIcon } from "@sanity/icons/Lock";
import { MarkerIcon } from "@sanity/icons/Marker";
import { RhombusOutlineIcon } from "@sanity/icons/RhombusOutline";
import {
  defineArrayMember,
  defineField,
  defineType,
  getPublishedId,
  isReference,
} from "sanity";
import { controlFields } from "./icon-fields/control.ts";
import { datastoreFields } from "./icon-fields/datastore.ts";
import { iceTriggerField } from "./icon-fields/security.ts";
import { surveyFields } from "./icon-fields/survey.ts";

export const iconTypes = [
  { title: "Datastore", value: "datastore", icon: DatabaseIcon },
  { title: "Junction", value: "junction", icon: CircleIcon },
  { title: "Gate", value: "gate", icon: LockIcon },
  { title: "Security Node", value: "iceSpawner", icon: RhombusOutlineIcon },
  { title: "Portal", value: "portal", icon: EnterIcon },
  { title: "Survey", value: "survey", icon: MarkerIcon },
  { title: "Control Node", value: "control", icon: ControlsIcon },
];

export const archiveNode = defineType({
  name: "archiveNode",
  title: "Icon",
  type: "document",
  icon: DocumentTextIcon,
  preview: {
    select: { title: "title", kind: "kind" },
    prepare({ title, kind }) {
      return {
        title,
        media: iconTypes.find(({ value }) => value === kind)?.icon ?? DocumentTextIcon,
      };
    },
  },
  fields: [
    defineField({
      name: "title",
      title: "Icon name",
      type: "string",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "archive",
      type: "reference",
      to: [{ type: "archive" }],
      hidden: true,
      readOnly: true,
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "kind",
      title: "Icon type",
      type: "string",
      options: {
        list: iconTypes.map(({ title, value }) => ({ title, value })),
        layout: "radio",
      },
      validation: (rule) =>
        rule
          .required()
          .custom(
            (value) =>
              !value ||
              iconTypes.some((type) => type.value === value) ||
              "Choose an icon type.",
          ),
    }),
    iceTriggerField,
    defineField({
      name: "portalArchive",
      title: "Destination archive",
      type: "reference",
      to: [{ type: "archive" }],
      description: "Players arrive at the destination archive’s starting icon.",
      hidden: ({ document }) => document?.kind !== "portal",
      options: {
        filter: ({ document }) => {
          const id = isReference(document?.archive)
            ? document.archive._ref
            : "";
          return {
            filter: "!(_id in $currentArchiveIds)",
            params: { currentArchiveIds: [id, `drafts.${id}`] },
          };
        },
      },
      validation: (rule) =>
        rule.custom(
          (value, { document }) =>
            document?.kind !== "portal" ||
            isReference(value) ||
            "Select a destination archive.",
        ),
    }),
    ...surveyFields,
    ...controlFields,
    defineField({
      name: "decryptPassword",
      title: "Decrypt password",
      type: "string",
      description:
        "Case-sensitive. Leave blank to make a datastore or survey accessible without a password. Use an in-game password because published Sanity fields are public.",
      hidden: ({ document }) =>
        document?.kind !== "gate" &&
        document?.kind !== "datastore" &&
        document?.kind !== "survey",
      validation: (rule) =>
        rule.custom((value, { document }) => {
          const kind = document?.kind;
          if (
            kind !== "gate" &&
            ((kind !== "datastore" && kind !== "survey") || !value)
          )
            return true;
          return (
            (typeof value === "string" &&
              value.trim().length > 0 &&
              value.length <= 128) ||
            "Enter a password of up to 128 characters."
          );
        }),
    }),
    ...datastoreFields,
    defineField({
      name: "connections",
      type: "array",
      description: "Connections go both ways. Add each connection at one end.",
      of: [
        defineArrayMember({
          type: "reference",
          to: [{ type: "archiveNode" }],
          options: {
            filter: ({ document }) => {
              const archive = document?.archive;
              const iconId = document?._id
                ? getPublishedId(document._id)
                : undefined;

              return {
                filter:
                  "archive._ref == $archiveId && !(_id in $currentIconIds)",
                params: {
                  archiveId: isReference(archive) ? archive._ref : "",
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
