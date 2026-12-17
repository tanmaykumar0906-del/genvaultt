import { z } from "zod";

export const blogStatusSchema = z.enum(["draft", "published"]);

export const blogCreateSchema = z.object({
  title: z.string().min(1).max(180),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/i, "Invalid slug."),
  excerpt: z.string().max(500).optional().nullable(),
  content: z.any().refine((value) => value !== undefined, "Content is required."),
  cover_image_url: z.string().url().max(500).optional().nullable(),
  tags: z.array(z.string().max(40)).max(20).optional().default([]),
  seo_title: z.string().max(160).optional().nullable(),
  seo_description: z.string().max(320).optional().nullable(),
  status: blogStatusSchema.optional().default("draft"),
  category_id: z.string().uuid().optional().nullable(),
}).strict();

export const blogPatchSchema = z.object({
  title: z.string().min(1).max(180).optional(),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/i, "Invalid slug.").optional(),
  excerpt: z.string().max(500).optional().nullable(),
  content: z.any().optional(),
  cover_image_url: z.string().url().max(500).optional().nullable(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  seo_title: z.string().max(160).optional().nullable(),
  seo_description: z.string().max(320).optional().nullable(),
  status: blogStatusSchema.optional(),
  category_id: z.string().uuid().optional().nullable(),
}).strict();
