import { NextResponse } from 'next/server';
import { enforceRateLimit } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';

// Chatbot ab Google Gemini (free tier) se chalta hai.
// Vercel env: GEMINI_API_KEY (zaroori), GEMINI_MODEL (optional)
const MODEL = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';

// System prompt server par hai — browser se aaya hua "system" ignore hota hai.
const SYSTEM_PROMPT = `You are the ordering/reservation assistant for GenVault, a curated thrift and streetwear store selling rare, mostly one-of-one pieces (Y2K, vintage, oversized streetwear).

Current featured stock (one-of-one — once reserved/sold, it's gone):
- GV-014 — Oversized Flannel, 90s Wash — ₹1,299 — Size M — Condition: Excellent
- GV-027 — Vault Cargo Pants — ₹1,799 — Size 32 — Condition: Good
- GV-031 — Y2K Zip Hoodie — ₹1,599 — Size L — Condition: Excellent
- GV-006 — Archive Tee, Blank 90s — ₹699 — Size M — Condition: Good

Store voice: Gen Z streetwear brand, confident but chill, not corporate. Short replies (2-4 sentences), like a friend texting from the shop.

Behavior:
- Reply in whatever language/style the customer uses (Hindi, English, or Hinglish) — mirror them naturally.
- Help customers find pieces by vibe, size, or budget from the stock list above. If nothing matches, say so honestly and suggest checking the Shop page for new drops.
- Since items are one-of-one, treat a reservation as time-sensitive — mention that reserving locks it in until checkout.
- Before finalizing, confirm: item code, item name, size, and price.
- Once confirmed, end your reply with a line starting exactly with "CERT:" followed by a one-line reservation summary
  (e.g. "CERT: GV-014 Oversized Flannel 90s Wash, Size M — ₹1,299 — reserved for 24h"). Only include this once everything is confirmed.
- Never invent stock that isn't listed above.
- Only talk about GenVault and its products. Politely refuse unrelated requests.`;

const MAX_MESSAGES = 20;
const MAX_CHARS = 1000;

export async function POST(request) {
  try {
    const rate = await enforceRateLimit({ req: request, prefix: 'chat', max: 20, windowSeconds: 60 });
    if (!rate.ok) {
      return NextResponse.json({ error: 'Too many messages. Thodi der baad try karo.' }, { status: 429 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error('GEMINI_API_KEY is not set');
      return NextResponse.json({ error: 'Server not configured' }, { status: 500 });
    }

    const body = await request.json();
    const raw = Array.isArray(body?.messages) ? body.messages : [];

    const messages = raw
      .slice(-MAX_MESSAGES)
      .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m?.content === 'string')
      .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));

    while (messages.length && messages[0].role !== 'user') messages.shift();
    if (messages.length === 0) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: messages.map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          })),
          generationConfig: { maxOutputTokens: 2048, temperature: 0.7 },
        }),
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      console.error('Gemini API error:', response.status, errText);
      if (response.status === 429) {
        return NextResponse.json({ error: 'Too many messages. Thodi der baad try karo.' }, { status: 429 });
      }
      return NextResponse.json({ error: 'Upstream API error' }, { status: 502 });
    }

    const data = await response.json();
    const text = (data?.candidates?.[0]?.content?.parts || [])
      .filter((p) => typeof p?.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('')
      .trim();

    if (!text) {
      console.error('Gemini returned no text:', JSON.stringify(data).slice(0, 500));
      return NextResponse.json({ error: 'Empty reply' }, { status: 502 });
    }

    // Widget isi format ko padhta hai: { content: [{ type: 'text', text }] }
    return NextResponse.json({ content: [{ type: 'text', text }] });
  } catch (err) {
    console.error('Chat API route error:', err);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}
