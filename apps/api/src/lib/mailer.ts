/**
 * Email. With RESEND_API_KEY and MAIL_FROM set, messages go out through Resend. Without them:
 * - development: each message is printed to the API console and appended to .dev/mail.jsonl at the repo root
 *   (gitignored; the e2e tests read links from it);
 * - test: API tests read `outbox`;
 * - production: nothing is sent and nothing about the message is logged (owners can still copy invite links).
 */
import { appendFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { waitUntil } from "@vercel/functions";
import { Resend } from "resend";

export type Mail = {
  kind: "welcome" | "invite" | "verify-email" | "reset-password" | "account-deleted" | "daily-digest";
  to: string;
  subject: string;
  /** Plain text, rendered from the same template as `html`. Tests and the dev log read this. */
  text: string;
  html?: string;
  link?: string;
  /** A one-time code shown in the email (email confirmation). Dev log and tests read it. */
  code?: string;
};

export const outbox: Mail[] = [];
const PROD = process.env.NODE_ENV === "production";
const TEST = process.env.NODE_ENV === "test";
const DEV_FILE = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../.dev/mail.jsonl");

let resend: Resend | null | undefined;
function provider() {
  if (resend === undefined) {
    const key = process.env.RESEND_API_KEY;
    resend = key && process.env.MAIL_FROM && !TEST ? new Resend(key) : null;
  }
  return resend;
}

export async function sendMail(mail: Mail): Promise<{ sent: boolean }> {
  const r = provider();
  if (r) {
    const { error } = await r.emails.send({
      from: process.env.MAIL_FROM!,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      ...(mail.html ? { html: mail.html } : {}),
      tags: [{ name: "kind", value: mail.kind.replace(/[^a-z0-9_-]/gi, "_") }],
    });
    // The error names the problem (bad key, unverified domain, quota), never the recipient or the link.
    if (error) {
      console.error(`[mail] ${mail.kind} failed: ${error.name}: ${error.message}`);
      return { sent: false };
    }
    return { sent: true };
  }
  if (PROD) {
    console.warn(`[mail] ${mail.kind} not sent: no email provider configured`);
    return { sent: false };
  }
  outbox.push(mail);
  if (outbox.length > 50) outbox.shift();
  if (!TEST) {
    console.info(
      `[mail:dev] to ${mail.to} | ${mail.subject}${mail.link ? `\n[mail:dev] link: ${mail.link}` : ""}${mail.code ? `\n[mail:dev] code: ${mail.code}` : ""}`,
    );
    await mkdir(dirname(DEV_FILE), { recursive: true });
    await appendFile(DEV_FILE, `${JSON.stringify({ ...mail, html: undefined, at: new Date().toISOString() })}\n`);
  }
  return { sent: false };
}

/** For sends that aren't awaited: log the failure without the address or link. */
export function logMailError(e: unknown) {
  console.error(`[mail] send threw: ${e instanceof Error ? e.message : String(e)}`);
}

/**
 * Send without making the request wait. On Vercel, work left running after the response can be frozen, so the
 * send is handed to waitUntil, which keeps the function alive until it settles. Elsewhere it simply runs.
 */
export function sendMailInBackground(mail: Mail | Promise<Mail>) {
  waitUntil(Promise.resolve(mail).then(sendMail).catch(logMailError));
}

const WEB = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
export const inviteLink = (invitationId: string) => `${WEB()}/invite/${invitationId}`;
