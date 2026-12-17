import { z } from "zod";

export const wishlistItemSchema = z.object({
  product_id: z.string().uuid(),
}).strict();

export const wishlistDeleteSchema = z.object({
  product_id: z.string().uuid(),
}).strict();
