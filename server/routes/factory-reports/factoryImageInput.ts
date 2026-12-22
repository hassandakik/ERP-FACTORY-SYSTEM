import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../lib/validateRequest";

// The handler keeps its "imageBase64 is required" check and String() reads.
const optionalText = z.string().nullable().optional();

export const sendFactoryImageInput = {
  query: emptyQuery,
  body: z.union([
    z.undefined(),
    z.strictObject({
      imageBase64: optionalText,
      date: optionalText,
      fileName: optionalText,
      caption: optionalText,
      reportLabel: optionalText,
      recipient: optionalText,
      destination: optionalText,
    }),
  ]),
} satisfies RequestSchemas;
