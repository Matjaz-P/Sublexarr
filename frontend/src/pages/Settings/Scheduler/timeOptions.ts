import type { SelectorOption } from "@/components";

export const timeOptions = Array.from(
  { length: 24 },
  (_, value): SelectorOption<number> => ({
    label: String(value) + ":00",
    value,
  }),
);
