// The deployment workflow fills in the public API URL. SES permissions stay in AWS.
export const emailApiUrl = "";

const messages = {
  email: "Enter a valid email address.",
  code: "Enter the six-digit code from your email.",
  incorrect: "That code is incorrect. Try again.",
  expired: "This code has expired or can no longer be used. Request a new code.",
  cooldown: "Please wait a minute before requesting another code.",
  limit: "Too many codes requested. Please try again later."
};
const unavailable = "Email verification is temporarily unavailable. Please try again.";

export async function emailRequest(route, payload) {
  if (!emailApiUrl) throw Error("Email verification is not configured for this deployment.");
  let response;
  try {
    response = await fetch(emailApiUrl + "/" + route, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw Error(unavailable);
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (Object.hasOwn(messages, result?.error)) throw Error(messages[result.error]);
    throw Error(response.status === 429 ? messages.limit : unavailable);
  }
  if (route === "verify") {
    if (result?.verified !== true) throw Error(unavailable);
    return;
  }
  if (typeof result?.session !== "string" || !/^[a-f0-9]{64}$/.test(result.session) ||
      !Number.isFinite(result.expiresAt) || !Number.isFinite(result.resendAfter)) throw Error(unavailable);
  return {
    session: result.session,
    expiresAt: result.expiresAt,
    resendAt: Date.now() + result.resendAfter * 1000
  };
}
