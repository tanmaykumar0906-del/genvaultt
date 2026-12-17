import { z } from "zod";

export const uploadFormSchema = z.object({
  product_id: z.string().uuid(),
  position: z.coerce.number().int().min(0).max(20).optional().default(0),
  alt_text: z.string().max(200).optional().default(""),
}).strict();

export const allowedUploadMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
export const allowedUploadExtensions = new Set(["jpg", "jpeg", "png", "webp"]);
export const uploadMaxBytes = Number(process.env.UPLOAD_MAX_BYTES ?? 5 * 1024 * 1024);
