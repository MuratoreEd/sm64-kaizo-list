import type { Env } from "./env";
import { fail } from "./http";

export interface Email {
  to: string;
  subject: string;
  /** Plain text. Kept as the only body: login mail doesn't need HTML, and plain text lands in spam less. */
  text: string;
}

const DEFAULT_FROM = "Kaizo64 <login@kaizo64.org>";

/** Can the API send login emails? Locally, with dev login on, they're printed to the console instead. */
export const emailEnabled = (env: Env) => !!env.RESEND_API_KEY || env.ALLOW_DEV_LOGIN === "true";

/** Sends an email through Resend (https://resend.com/docs/api-reference/emails/send-email). */
export async function sendEmail(env: Env, email: Email): Promise<void> {
  if (!env.RESEND_API_KEY) {
    if (env.ALLOW_DEV_LOGIN !== "true") fail(503, "Email login isn't set up on the server yet");
    console.log(`\n[email] to ${email.to}: ${email.subject}\n${email.text}\n`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM || DEFAULT_FROM, to: [email.to], subject: email.subject, text: email.text }),
  });
  if (!res.ok) {
    console.error(`Resend refused an email: HTTP ${res.status} ${await res.text().catch(() => "")}`);
    fail(502, "Couldn't send the email. Try again in a few minutes.");
  }
}
