// Cloudflare Worker: takes a problem text and returns one AI suggestion (Google Gemini).
// The Gemini key lives only here, as the secret GEMINI_API_KEY.
// Deploy: wrangler deploy  (then: wrangler secret put GEMINI_API_KEY)

const ALLOWED_ORIGINS = ["https://itsmeprithvi.github.io"];
const MODEL = "gemini-3.5-flash-lite";

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };

    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (request.method !== "POST") return json({ error: "method" }, 405, cors);
    if (!ALLOWED_ORIGINS.includes(origin)) return json({ error: "origin" }, 403, cors);

    let body;
    try { body = await request.json(); } catch { return json({ error: "bad_json" }, 400, cors); }

    const text = String(body.text || "").slice(0, 500).trim();
    if (!text) return json({ error: "empty" }, 400, cors);
    const lang = body.lang === "hi" ? "Hindi (Devanagari script)" : "English";

    const upstream = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" + MODEL + ":generateContent",
      {
        method: "POST",
        headers: {
          "x-goog-api-key": env.GEMINI_API_KEY,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: body.mode === "impact"
                ? "The user describes a problem. List 3 realistic things that could happen if it stays unsolved. " +
                  "One short sentence per line, no numbering, no exaggeration. Reply only in " + lang + "."
                : "You are a practical coach inside a problem-solving app. The user describes a problem. " +
                "Reply with ONE specific, practical suggestion in 2 to 3 short sentences that addresses their exact problem. " +
                "No greetings, no generic advice such as 'stay positive'. " +
                "Reply only in " + lang + ".",
            }],
          },
          contents: [{ role: "user", parts: [{ text }] }],
          generationConfig: { maxOutputTokens: 1000 },
        }),
      }
    );

    if (!upstream.ok) return json({ error: "upstream" }, 502, cors);
    const data = await upstream.json();
    const suggestion = ((data.candidates || [])[0]?.content?.parts || [])
      .map((p) => p.text || "")
      .join("")
      .trim();
    if (!suggestion) return json({ error: "empty_reply" }, 502, cors);
    return json({ suggestion, mode: body.mode || "suggest" }, 200, cors);
  },
};
