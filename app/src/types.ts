import { z } from "zod";

export const QuoteRequestSchema = z.object({
  material: z.string().min(3).describe("Material spec, e.g. 'aluminum cans 355mL'"),
  region: z.string().optional().describe("Delivery region, e.g. 'BC, Canada'"),
  volume: z.string().optional().describe("Order volume, e.g. '40 truckloads' or '5000 units'"),
  urgency: z.enum(["standard", "rush"]).optional().default("standard"),
});
export type QuoteRequest = z.infer<typeof QuoteRequestSchema>;

export const SupplierQuoteSchema = z.object({
  supplier: z.string(),
  sourceUrl: z.string().url(),
  price: z.number().describe("Unit price"),
  priceUnit: z.string().describe("Per-unit basis, e.g. 'per 1000 units', 'per kg'"),
  currency: z.string().default("USD"),
  moq: z.string().optional().describe("Minimum order quantity"),
  leadTimeDays: z.number().optional(),
  lastUpdated: z.string().optional(),
  notes: z.string().optional(),
  scrapedAt: z.string().describe("ISO timestamp"),
});
export type SupplierQuote = z.infer<typeof SupplierQuoteSchema>;

export const QuoteSheetSchema = z.object({
  request: QuoteRequestSchema,
  quotes: z.array(SupplierQuoteSchema),
  bestQuote: SupplierQuoteSchema.optional(),
  summary: z.string().describe("Human-readable summary of the spread"),
  citedMdUrl: z.string().url().optional(),
  citedMdId: z.string().optional().describe("Senso KB content ID for the published cited.md entry"),
  generatedAt: z.string(),
  cached: z.boolean().optional().describe("True if served from Redis cache"),
});
export type QuoteSheet = z.infer<typeof QuoteSheetSchema>;
