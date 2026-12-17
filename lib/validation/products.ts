import { z } from "zod";

export const productStatusSchema = z.enum(["draft", "live", "sold", "archived"]);
export const productConditionSchema = z.enum(["Fair", "Good", "Excellent", "One of One"]);

export const productCreateSchema = z.object({
  name: z.string().min(1).max(180),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/i, "Invalid slug."),
  description: z.string().max(5000).optional(),
  price_paise: z.number().int().nonnegative(),
  category_id: z.string().uuid().optional().nullable(),
  collection_id: z.string().uuid().optional().nullable(),
  size: z.string().max(64).optional().nullable(),
  material: z.string().max(120).optional().nullable(),
  era_style: z.string().max(80).optional().nullable(),
  condition: productConditionSchema.optional().default("Good"),
  measurements: z.record(z.any()).optional(),
  stock: z.number().int().nonnegative().optional().default(1),
  is_featured: z.boolean().optional().default(false),
  is_one_of_one: z.boolean().optional().default(false),
  is_sold: z.boolean().optional().default(false),
  status: productStatusSchema.optional().default("draft"),
  tags: z.array(z.string().max(40)).max(20).optional().default([]),
}).strict();

export const productPatchSchema = z.object({
  name: z.string().min(1).max(180).optional(),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/i, "Invalid slug.").optional(),
  description: z.string().max(5000).optional(),
  price_paise: z.number().int().nonnegative().optional(),
  category_id: z.string().uuid().optional().nullable(),
  collection_id: z.string().uuid().optional().nullable(),
  size: z.string().max(64).optional().nullable(),
  material: z.string().max(120).optional().nullable(),
  era_style: z.string().max(80).optional().nullable(),
  condition: productConditionSchema.optional(),
  measurements: z.record(z.any()).optional(),
  stock: z.number().int().nonnegative().optional(),
  is_featured: z.boolean().optional(),
  is_one_of_one: z.boolean().optional(),
  is_sold: z.boolean().optional(),
  status: productStatusSchema.optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
}).strict();

export const productIdSchema = z.object({ id: z.string().uuid() }).strict();
