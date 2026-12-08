import { contactSchema } from "@/lib/validations";
import { sendContactEmail } from "@/lib/email";
import { apiError, apiSuccess } from "@/lib/api";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";

export async function POST(request: Request) {
  try {
    const limit = await enforceRateLimit("default", request);
    const headers = rateLimitHeaders(limit);
    if (!limit.allowed) {
      const res = apiError("Too many requests. Please try again shortly.", 429);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const body = await request.json();
    const parsed = contactSchema.safeParse(body);

    if (!parsed.success) {
      const res = apiError(parsed.error.errors[0]?.message || "Invalid input", 400);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const { name, email, subject, message } = parsed.data;

    const sent = await sendContactEmail(name, email, subject, message);
    if (!sent) {
      const res = apiError(
        "Contact email is not configured. Please try again later or email support directly.",
        503
      );
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const res = apiSuccess({ message: "Message sent successfully" });
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  } catch (error) {
    console.error("Contact form error:", error);
    return apiError("Failed to send message", 500);
  }
}
