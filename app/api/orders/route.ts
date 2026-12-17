// app/api/orders/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { genericRouteError, forbidden, tooManyRequests, unauthorized } from "@/lib/security/errors";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { readJsonWithLimit } from "@/lib/security/request";
import { checkoutSchema } from "@/lib/validation/orders";

export async function GET(req: NextRequest) {
  try {
    const rateLimit = await enforceRateLimit({
      req,
      prefix: "user-orders",
      max: Number(process.env.RATE_LIMIT_USER_MAX ?? 60),
      windowSeconds: Number(process.env.RATE_LIMIT_USER_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many order requests. Please try again later.", rateLimit.retryAfter);

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return unauthorized();

    const { searchParams } = new URL(req.url);
    const wantsAll = searchParams.get("all") === "true";
    let query = supabase.from("orders").select("*, items:order_items(*)").order("created_at", { ascending: false });

    if (wantsAll) {
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
      if (profile?.role !== "admin") return forbidden();
    } else {
      query = query.eq("user_id", user.id);
    }

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: "Unable to load orders." }, { status: 400 });
    return NextResponse.json({ orders: data });
  } catch (error) {
    return genericRouteError("orders read failed", error, "Unable to load orders.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const rateLimit = await enforceRateLimit({
      req,
      prefix: "checkout",
      max: Number(process.env.RATE_LIMIT_CHECKOUT_MAX ?? 30),
      windowSeconds: Number(process.env.RATE_LIMIT_CHECKOUT_WINDOW_SECONDS ?? 60),
    });
    if (!rateLimit.ok) return tooManyRequests("Too many checkout attempts. Please try again later.", rateLimit.retryAfter);

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return unauthorized();

    const json = await readJsonWithLimit(req, checkoutSchema);
    if (!json.ok) return NextResponse.json({ error: "Invalid request." }, { status: Number((json as any).status ?? 400) });

    const body = json.data;
    const productIds = body.items.map((item) => item.product_id);
    const { data: products, error: prodErr } = await supabase
      .from("products")
      .select("id, name, price_paise, stock, status")
      .in("id", productIds);

    if (prodErr) return NextResponse.json({ error: "Unable to create the order." }, { status: 400 });
    if (!products || products.length !== productIds.length) {
      return NextResponse.json({ error: "Unable to create the order." }, { status: 400 });
    }

    const byId = new Map(products.map((product) => [product.id, product]));
    let subtotal = 0;
    const lineItems = body.items.map((item) => {
      const product = byId.get(item.product_id);
      if (!product) {
        throw new Error("One or more products are unavailable.");
      }
      if (product.status !== "live" || product.stock < item.quantity) {
        throw new Error("One or more products are unavailable in that quantity.");
      }
      subtotal += product.price_paise * item.quantity;
      return {
        product_id: product.id,
        product_name_snapshot: product.name,
        price_paise_snapshot: product.price_paise,
        size: item.size ?? null,
        quantity: item.quantity,
      };
    });

    const shipping = body.shipping_paise ?? 0;
    const total = subtotal + shipping;
    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .insert({
        user_id: user.id,
        contact_email: body.contact_email,
        shipping_address: body.shipping_address,
        subtotal_paise: subtotal,
        shipping_paise: shipping,
        total_paise: total,
        status: "pending",
      })
      .select()
      .single();

    if (orderErr) return NextResponse.json({ error: "Unable to create the order." }, { status: 400 });

    const { error: itemsErr } = await supabase
      .from("order_items")
      .insert(lineItems.map((lineItem) => ({ ...lineItem, order_id: order.id })));

    if (itemsErr) {
      await supabase.from("orders").delete().eq("id", order.id);
      return NextResponse.json({ error: "Unable to create the order." }, { status: 400 });
    }

    for (const lineItem of lineItems) {
      const product = byId.get(lineItem.product_id)!;
      const nextStock = product.stock - lineItem.quantity;
      await supabase
        .from("products")
        .update({ stock: nextStock, is_sold: nextStock <= 0, status: nextStock <= 0 ? "sold" : "live" })
        .eq("id", lineItem.product_id);
    }

    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    return genericRouteError("checkout failed", error, "Unable to create the order.");
  }
}
