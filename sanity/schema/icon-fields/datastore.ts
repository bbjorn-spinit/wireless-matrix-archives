import { defineArrayMember, defineField, isReference } from "sanity";

export const datastoreFields = [
  defineField({
    name: "datastoreContent",
    title: "Information",
    type: "array",
    of: [
      defineArrayMember({
        type: "block",
        styles: [
          { title: "Normal", value: "normal" },
          { title: "Heading", value: "h3" },
          { title: "Subheading", value: "h4" },
          { title: "Quote", value: "blockquote" },
        ],
      }),
      defineArrayMember({
        type: "image",
        options: { hotspot: true },
        validation: (rule) => rule.required().assetRequired(),
        fields: [
          defineField({
            name: "alt",
            title: "Image description",
            type: "string",
            validation: (rule) => rule.required().min(1),
          }),
          defineField({
            name: "caption",
            type: "string",
          }),
        ],
      }),
    ],
    hidden: ({ document }) => document?.kind !== "datastore",
    validation: (rule) =>
      rule.custom((value, { document }) => {
        if (document?.kind !== "datastore") return true;
        if (
          !value?.length &&
          typeof document.information === "string" &&
          document.information.trim()
        )
          return true;
        const hasContent = value?.some((block) => {
          if (!block || typeof block !== "object") return false;
          if ("_type" in block && block._type === "image")
            return "asset" in block && isReference(block.asset);
          if (!("children" in block) || !Array.isArray(block.children))
            return false;
          return block.children.some(
            (child) =>
              child?._type === "span" &&
              typeof child.text === "string" &&
              child.text.trim(),
          );
        });
        return hasContent || "Add text or a picture to this datastore.";
      }),
  }),
  defineField({
    name: "information",
    title: "Original plain text",
    type: "text",
    description:
      "This text is shown in the archive until you add rich text above. Copy it into Information to format it.",
    readOnly: true,
    hidden: ({ document }) =>
      document?.kind !== "datastore" || !document.information,
  }),
];
