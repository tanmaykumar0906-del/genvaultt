import { z } from "zod";

export const emailSchema = z
  .string({ required_error: "Email is required." })
  .trim()
  .min(3, "Email is too short.")
  .max(254, "Email is too long.")
  .email("Invalid email address.")
  .transform((value) => value.toLowerCase());

export const passwordSchema = z
  .string({ required_error: "Password is required." })
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password is too long.");

export const fullNameSchema = z
  .string()
  .max(120, "Name is too long.")
  .refine((value) => value.trim().length > 0, "Name is required.");

export const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
}).strict();

export const signupSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  full_name: fullNameSchema.optional(),
}).strict();

export const resetPasswordSchema = z.object({
  email: emailSchema,
}).strict();
