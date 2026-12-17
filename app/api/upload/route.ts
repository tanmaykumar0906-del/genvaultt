// app/api/upload/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { genericRouteError, forbidden, tooManyRequests, unauthorized } from "@/lib/security/errors";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { readFormDataWithLimit } from "@/lib/security/request";
import { allowedUploadExtensions, allowedUploadMimeTypes, uploadFormSchema, uploadMaxBytes } from "@/lib/validation/upload";

const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const WEBP_MAGIC = [0x52, 0x49, 0x46, 0x46];

export async function POST(req: NextRequest) {
  try {
    const rateLimit = await enforceRateLimit({
      req,
      key: "admin-upload",
      prefix: "admin-upload",
      max: Number(process.env.RATE_LIMIT_UPLOAD_MAX ?? 25),
      windowSeconds: Number(process.env.RATE_LIMIT_UPLOAD_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many uploads. Please try again later.", rateLimit.retryAfter);

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return unauthorized();

    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "admin") return forbidden();

    const formResult = await readFormDataWithLimit(req, Number(process.env.UPLOAD_MAX_BYTES ?? uploadMaxBytes));
    if (!formResult.ok) return NextResponse.json({ error: "Payload too large." }, { status: formResult.status });

    const formData = formResult.formData;
    const file = formData.get("file");
    const productId = formData.get("product_id");
    const parsed = uploadFormSchema.safeParse({
      product_id: productId,
      position: formData.get("position"),
      alt_text: formData.get("alt_text") ?? "",
    });

    if (!(file instanceof File) || !parsed.success || !productId || typeof productId !== "string") {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const fileBuffer = Buffer.from(await file.arrayBuffer());
    if (fileBuffer.length === 0 || fileBuffer.length > Number(process.env.UPLOAD_MAX_BYTES ?? uploadMaxBytes)) {
      return NextResponse.json({ error: "File too large." }, { status: 413 });
    }

    const ext = getValidatedExtension(file.name, fileBuffer);
    if (!ext) {
      return NextResponse.json({ error: "Unsupported file type." }, { status: 415 });
    }

    const path = `${productId}/${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from("product-images")
      .upload(path, fileBuffer, { contentType: getContentType(ext), upsert: false });

    if (uploadError) return NextResponse.json({ error: "Unable to upload the image." }, { status: 400 });

    try {
      const { data: row, error: dbError } = await supabase
        .from("product_images")
        .insert({ product_id: productId, storage_path: path, position: parsed.data.position, alt_text: parsed.data.alt_text })
        .select()
        .single();

      if (dbError) {
        await supabase.storage.from("product-images").remove([path]);
        return NextResponse.json({ error: "Unable to save the image metadata." }, { status: 400 });
      }

      const { data: publicUrl } = supabase.storage.from("product-images").getPublicUrl(path);
      return NextResponse.json({ image: row, url: publicUrl.publicUrl }, { status: 201 });
    } catch (error) {
      await supabase.storage.from("product-images").remove([path]);
      throw error;
    }
  } catch (error) {
    return genericRouteError("upload failed", error, "Unable to upload the image.");
  }
}

function getValidatedExtension(fileName: string, fileBuffer: Buffer) {
  const lowerName = fileName.toLowerCase();
  const extension = lowerName.split(".").pop();
  if (!extension || !allowedUploadExtensions.has(extension)) return null;

  const signature = fileBuffer.subarray(0, 12);
  const jpeg = signature[0] === JPEG_MAGIC[0] && signature[1] === JPEG_MAGIC[1] && signature[2] === JPEG_MAGIC[2];
  const png = signature.slice(0, PNG_MAGIC.length).every((byte, index) => byte === PNG_MAGIC[index]);
  const webp = signature.slice(0, 4).every((byte, index) => byte === WEBP_MAGIC[index]) && signature.slice(8, 12).toString("ascii", 0, 4) === "WEBP";

  if (extension === "jpg" || extension === "jpeg") {
    return jpeg ? "jpg" : null;
  }
  if (extension === "png") {
    return png ? "png" : null;
  }
  if (extension === "webp") {
    return webp ? "webp" : null;
  }
  return null;
}

function getContentType(ext: string) {
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return "image/jpeg";
}
