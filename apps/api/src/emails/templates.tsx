// Gawi's emails. None of them repeats text a user typed (names, workspace names): anyone can sign up or invite
// with someone else's address, and the message goes out from Gawi's domain.
import { Action, ART, C, Code, GawiEmail, P, webUrl } from "./layout.tsx";

export function WelcomeEmail({ code }: { code: string }) {
  return (
    <GawiEmail
      preview={`Day one starts now. Your code is ${code}.`}
      art={ART.hi}
      heading="Day one starts now."
      footnote="You signed up for Gawi with this address."
    >
      <P>So glad you're here. Type this code in Gawi to confirm it's you:</P>
      <Code code={code} />
      <P muted>Works for 10 minutes. Didn't sign up? Ignore this.</P>
    </GawiEmail>
  );
}

export function VerifyEmail({ code }: { code: string }) {
  return (
    <GawiEmail
      preview={`Your Gawi code is ${code}.`}
      art={ART.mail}
      heading="Is this you?"
      footnote="Someone asked to confirm this address on Gawi."
    >
      <P>Type this code in Gawi and you're confirmed. Then resets and invites always find you.</P>
      <Code code={code} />
      <P muted>Works for 10 minutes. Not you? Ignore this.</P>
    </GawiEmail>
  );
}

export function ResetPasswordEmail({ url }: { url: string }) {
  return (
    <GawiEmail
      preview="Pick a new password and you're back in."
      art={ART.key}
      heading="Locked out? It happens."
      footnote="A password reset was asked for this address."
    >
      <P>Pick a new password and you're back with your habits in a minute.</P>
      <Action href={url}>Choose a new password</Action>
      <P muted>Works once, for 1 hour. Not you? Your password stays as it is.</P>
    </GawiEmail>
  );
}

export function InviteEmail({ url }: { url: string }) {
  return (
    <GawiEmail
      preview="There's a spot saved for you in a shared workspace on Gawi."
      art={ART.two}
      heading="There's a spot saved for you."
      footnote="Someone invited this address to a workspace on Gawi."
    >
      <P>You're invited to a shared workspace, to plan tasks, money and goals together.</P>
      <Action href={url}>See the invite</Action>
      <P muted>You'll see who sent it after you sign in. Expires in 7 days.</P>
    </GawiEmail>
  );
}

export function AccountDeletedEmail() {
  return (
    <GawiEmail
      preview="Thank you for the days you spent with Gawi. We kept a square for you."
      art={ART.heart}
      heading="Thank you for the days you showed up."
      footnote="The Gawi account for this address was deleted."
    >
      <P>Your account and everything in it is gone. We kept one square for you, just in case.</P>
      <Action href={`${webUrl()}/sign-up`}>Start again</Action>
      <P muted>Wasn't you? Change that password wherever else you use it.</P>
    </GawiEmail>
  );
}

export type DigestLine = { when: string; title: string };

/** Today's events and bills. Titles come from the recipient's own workspaces; they render as plain text, never links. */
export function DailyDigestEmail({ day, events, bills }: { day: string; events: DigestLine[]; bills: DigestLine[] }) {
  const count = events.length + bills.length;
  const things = `${count} thing${count === 1 ? "" : "s"}`;
  return (
    <GawiEmail
      preview={`Good morning. ${things} on your day.`}
      art={ART.sun}
      heading="Good morning."
      footnote="Your morning summary. Turn it off in Settings."
    >
      <P>
        {day}. {things} on your day, you've got this.
      </P>
      {events.length > 0 && <DigestList label="Calendar" lines={events} />}
      {bills.length > 0 && <DigestList label="Bills due" lines={bills} />}
      <Action href={`${webUrl()}/today`}>Open my day</Action>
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
              fontSize: 13,
              fontWeight: 600,
              color: C.ink,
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
                width: 84,
                padding: "10px 0",
                borderTop: `1px solid ${C.border}`,
                fontSize: 13,
                fontWeight: 600,
                color: C.g2,
                verticalAlign: "top",
                whiteSpace: "nowrap",
              }}
            >
              {l.when}
            </td>
            <td
              style={{
                padding: "10px 0",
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
