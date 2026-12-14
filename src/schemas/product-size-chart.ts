import { z } from "zod";

export const measurementFields = ["chest", "waist", "hip", "length"] as const;
const measurement = z.number().positive().max(1000).nullable();

export const sizeChartRowsSchema = z.array(z.strictObject({
  size: z.string().trim().min(1).max(50),
  chest: measurement,
  waist: measurement,
  hip: measurement,
  length: measurement,
}).refine((row) => measurementFields.some((field) => row[field] !== null), "Enter at least one measurement per size.")).max(30)
  .refine((rows) => new Set(rows.map((row) => row.size.toLowerCase())).size === rows.length, "Each size can appear only once.");

export const productSizeChartSchema = z.strictObject({
  unit: z.enum(["cm", "in"]),
  rows: sizeChartRowsSchema,
});

export type ProductSizeChart = z.infer<typeof productSizeChartSchema>;
