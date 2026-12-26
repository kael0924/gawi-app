// Gawi's emails. None of them repeats text a user typed (names, workspace names): anyone can sign up or invite
// with someone else's address, and the message goes out from Gawi's domain.
import { Action, C, Divider, GawiEmail, P, WeekStrip, webUrl } from "./layout.tsx";

export function WelcomeEmail({ url }: { url: string }) {
  return (
    <GawiEmail
      preview="Your Personal workspace is ready. One quick step: confirm your email."
      heading="Welcome to Gawi"
      footnote="You're getting this because this address was used to create a Gawi account."
    >
      <P>
        Thank you for joining. Your Personal workspace is ready: habits, tasks, money, food, goals, notes and your
        diary, in one place.
      </P>
      <P>One quick step: confirm this is your email, so you can reset your password and join shared workspaces.</P>
      <Action href={url}>Confirm my email</Action>
      <Divider />
      <WeekStrip filled={1} size={12} />
      <P>
        <br />A good first step: open Today and add one habit you want to keep. Every day you do it fills a square.
      </P>
      <P muted>
        The link works for one hour. You can send a new one from Settings, Profile. If you didn't create this account,
        ignore this email and the address stays unconfirmed.
      </P>
    </GawiEmail>
  );
}

export function VerifyEmail({ url }: { url: string }) {
  return (
    <GawiEmail
      preview="Confirm your email for Gawi."
      heading="Confirm your email"
      footnote="You're getting this because someone asked to confirm this address on Gawi."
    >
      <P>Confirm this address to reset your password, invite people and join shared workspaces.</P>
      <Action href={url}>Confirm my email</Action>
      <P muted>The link works for one hour. If you didn't ask for this, you can ignore this email.</P>
    </GawiEmail>
  );
}

export function ResetPasswordEmail({ url }: { url: string }) {
  return (
    <GawiEmail
      preview="Choose a new password for Gawi."
      heading="Reset your password"
      footnote="You're getting this because a password reset was requested for this address."
    >
      <P>Someone, hopefully you, asked to reset the password for this Gawi account.</P>
      <Action href={url}>Choose a new password</Action>
      <P muted>
        The link works once, for one hour. If you didn't ask for this, ignore this email: your password stays the same.
      </P>
    </GawiEmail>
  );
}

export function InviteEmail({ url }: { url: string }) {
  return (
    <GawiEmail
      preview="You're invited to a shared workspace on Gawi."
      heading="You're invited to a shared workspace"
      footnote="You're getting this because someone invited this address to a workspace on Gawi."
    >
      <P>Someone invited you to a shared workspace on Gawi, for planning tasks, money and goals together.</P>
      <Action href={url}>See the invite</Action>
      <P muted>
        The invite page shows who sent it. It works for seven days. If you weren't expecting this, you can ignore it.
      </P>
    </GawiEmail>
  );
}

export function AccountDeletedEmail() {
  return (
    <GawiEmail
      preview="Your Gawi account is deleted. Thank you for the time you spent with us."
      heading="Your account is deleted"
      footnote="You're getting this because the Gawi account for this address was deleted."
    >
      <P>
        Thank you for using Gawi. Your account and your Personal workspace are deleted, with everything in them: habits,
        tasks, money, food, goals, notes and your diary.
      </P>
      <P>Things you added to shared workspaces stay there for the other members, under the workspace owner.</P>
      <WeekStrip filled={0} size={12} />
      <P>
        <br />
        If you ever want to start again, you're welcome back any time:{" "}
        <a href={`${webUrl()}/sign-up`} style={{ color: "#18181b" }}>
          create a new account
        </a>
        .
      </P>
      <P muted>
        This can't be undone. If you didn't delete your account, someone else had your password: use a different
        password anywhere you used the same one.
      </P>
    </GawiEmail>
  );
}

export type DigestLine = { when: string; title: string };

/** Today's events and bills. Titles come from the recipient's own workspaces; they render as plain text, never links. */
export function DailyDigestEmail({ day, events, bills }: { day: string; events: DigestLine[]; bills: DigestLine[] }) {
  const count = events.length + bills.length;
  return (
    <GawiEmail
      preview={`${count} thing${count === 1 ? "" : "s"} on your day: ${[...events, ...bills].map((l) => l.title).join(", ")}`.slice(
        0,
        140,
      )}
      heading={`Your ${day}`}
      footnote="You're getting this because the morning email is on. Turn it off in Settings, Notifications."
    >
      {events.length > 0 && <DigestList label="Calendar" lines={events} />}
      {bills.length > 0 && <DigestList label="Bills due" lines={bills} />}
      <Action href={`${webUrl()}/today`}>Open Today</Action>
    </GawiEmail>
  );
}

function DigestList({ label, lines }: { label: string; lines: DigestLine[] }) {
  return (
    <table
      role="presentation"
      width="100%"
      cellPadding={0}
      cellSpacing={0}
      style={{ margin: "4px 0 18px", borderCollapse: "collapse" }}
    >
      <tbody>
        <tr>
          <td
            colSpan={2}
            style={{
              paddingBottom: 6,
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: 0.4,
              textTransform: "uppercase",
              color: C.muted,
            }}
          >
            {label}
          </td>
        </tr>
        {lines.map((l, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a static list in an email
          <tr key={i}>
            <td
              style={{
                width: 92,
                padding: "8px 0",
                borderTop: `1px solid ${C.border}`,
                fontSize: 13,
                color: C.muted,
                verticalAlign: "top",
                whiteSpace: "nowrap",
              }}
            >
              {l.when}
            </td>
            <td
              style={{
                padding: "8px 0",
                borderTop: `1px solid ${C.border}`,
                fontSize: 15,
                color: C.ink,
                verticalAlign: "top",
              }}
            >
              {l.title}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
