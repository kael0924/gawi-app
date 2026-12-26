// Every email Gawi sends, ready for sendMail: HTML and plain text rendered from one template.
import type { ReactElement } from "react";
import { render } from "react-email";
import type { Mail } from "../lib/mailer.ts";
import {
  AccountDeletedEmail,
  DailyDigestEmail,
  type DigestLine,
  InviteEmail,
  ResetPasswordEmail,
  VerifyEmail,
  WelcomeEmail,
} from "./templates.tsx";

async function compose(
  kind: Mail["kind"],
  to: string,
  subject: string,
  el: ReactElement,
  link?: string,
  code?: string,
): Promise<Mail> {
  const [html, text] = await Promise.all([render(el), render(el, { plainText: true })]);
  // The square pictures are empty table cells: drop the blank lines they leave in the plain-text version.
  const tidy = text
    .replace(/^[\s\u00a0]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { kind, to, subject, html, text: tidy, link, code };
}

export const welcomeMail = (to: string, code: string) =>
  compose("welcome", to, `Welcome to Gawi · your code is ${code}`, <WelcomeEmail code={code} />, undefined, code);
export const verifyMail = (to: string, code: string) =>
  compose("verify-email", to, `${code} is your Gawi code`, <VerifyEmail code={code} />, undefined, code);
export const resetMail = (to: string, url: string) =>
  compose("reset-password", to, "Reset your Gawi password", <ResetPasswordEmail url={url} />, url);
export const inviteMail = (to: string, url: string) =>
  compose("invite", to, "You're invited to a shared workspace on Gawi", <InviteEmail url={url} />, url);
export const accountDeletedMail = (to: string) =>
  compose("account-deleted", to, "Your Gawi account is deleted", <AccountDeletedEmail />);
export const digestMail = (to: string, day: string, events: DigestLine[], bills: DigestLine[]) =>
  compose(
    "daily-digest",
    to,
    `Today on Gawi: ${events.length + bills.length} on your day`,
    <DailyDigestEmail day={day} events={events} bills={bills} />,
  );
