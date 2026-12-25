/**
 * Email is stubbed until a provider is approved (PLAN: React Email + Resend). In development each message is
 * printed to the API console so its link can be opened by hand; tests read `outbox`. In production nothing is
 * sent and nothing about the message is logged (owners can still copy invite links from the app).
 */
export type Mail = { kind: "invite" | "verify-email"; to: string; subject: string; text: string; link?: string };

export const outbox: Mail[] = [];
const PROD = process.env.NODE_ENV === "production";

export async function sendMail(mail: Mail): Promise<{ sent: boolean }> {
  if (PROD) {
    console.warn(`[mail] ${mail.kind} not sent: no email provider configured`);
    return { sent: false };
  }
  outbox.push(mail);
  if (outbox.length > 50) outbox.shift();
  if (process.env.NODE_ENV !== "test")
    console.info(`[mail:dev] to ${mail.to} | ${mail.subject}${mail.link ? `\n[mail:dev] link: ${mail.link}` : ""}`);
  return { sent: false };
}

const WEB = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
export const inviteLink = (invitationId: string) => `${WEB()}/invite/${invitationId}`;
