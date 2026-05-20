import { z } from "zod";

const DateParam = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format")
  .refine((val) => !isNaN(Date.parse(val)), "Must be a valid calendar date");

  

export const StatsQuery = z
  .object({
    from: DateParam.optional(),
    to: DateParam.optional(),
  })
  .refine(
    (data) => {
      if (data.from && data.to) return data.from <= data.to;
      return true;
    },
    { message: "'from' must be before or equal to 'to'", path: ["from"] },
  );

  export type StatsQueryType = z.infer<typeof StatsQuery>;
