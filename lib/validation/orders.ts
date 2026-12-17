import { z } from "zod";

export const shippingAddressSchema = z.object({
  name: z.string().min(1).max(120),
  line1: z.string().min(1).max(200),
  line2: z.string().max(200).optional().nullable(),
  city: z.string().min(1).max(120),
  state: z.string().min(1).max(120),
  postal_code: z.string().min(3).max(20),
  country: z.string().min(2).max(80),
  phone: z.string().min(4).max(40),
}).strict();

export const checkoutItemSchema = z.object({
  product_id: z.string().uuid(),
  quantity: z.number().int().min(1).max(10).default(1),
  size: z.string().max(32).optional().nullable(),
}).strict();

export const checkoutSchema = z.object({
  items: z.array(checkoutItemSchema).min(1).max(50),
  contact_email: z.string().trim().email().max(254),
  shipping_address: shippingAddressSchema,
  shipping_paise: z.number().int().nonnegative().optional().default(0),
}).strict();

export const orderStatusSchema = z.enum(["pending", "paid", "packed", "shipped", "delivered", "cancelled"]);
