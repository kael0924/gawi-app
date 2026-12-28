import type { Metadata } from "next";
import Link from "next/link";
import { LegalDoc, type LegalSection } from "@/components/legal-doc";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy Notice" };

const mail = <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>;

const sections: LegalSection[] = [
  {
    id: "who",
    title: "Who we are",
    body: (
      <>
        <p>
          Gawi is run by <strong>{LEGAL.operator}</strong> in the Philippines. We decide how your personal data is used
          in Gawi, which makes us its personal information controller under the Data Privacy Act of 2012 (Republic Act
          No. 10173).
        </p>
        <p>For anything about your data, including the requests in "Your rights" below, email {mail}.</p>
      </>
    ),
  },
  {
    id: "collect",
    title: "What we collect",
    body: (
      <>
        <h3>What you give us</h3>
        <ul>
          <li>
            Your account: name, email address, password (stored only as a one-way hash), timezone and profile photo.
          </li>
          <li>
            What you put in Gawi: tasks, habits and trackers, food logs, diary entries, notes, money (accounts,
            transactions, bills, income), calendar events, goals, and the photos and PDFs you attach.
          </li>
          <li>Your settings: modules, look, reminders, quiet hours and notification choices.</li>
          <li>Email addresses of people you invite to a shared workspace.</li>
          <li>
            If you turn it on: your two-step sign-in secret and backup codes, and your own Google Gemini key (stored
            encrypted; we show only its last four characters).
          </li>
        </ul>
        <h3>What we record when you use Gawi</h3>
        <ul>
          <li>Sign-in sessions: when you signed in, your IP address and the browser or device you used.</li>
          <li>Short-lived counters by IP address and account that stop repeated guessing and abuse.</li>
          <li>If you allow notifications: the address your browser gives us to deliver them.</li>
          <li>Basic server logs our hosting provider keeps for a short time to run and fix the service.</li>
        </ul>
        <h3>Health and money details</h3>
        <p>
          Food logs, weight or other health trackers, and money records can be sensitive. You choose what to log, and
          Gawi works without any of it. We handle these details only to show them back to you and the people you share a
          workspace with, and only with your consent, which you give when you create your account and can take back by
          deleting the records or your account.
        </p>
        <h3>Locked notes</h3>
        <p>
          Locked notes are encrypted on your device before they are saved. Gawi can't read them and can't recover them
          if you lose both your passphrase and your recovery phrase.
        </p>
        <p>We don't use advertising or analytics trackers, and we don't buy data about you from anyone.</p>
      </>
    ),
  },
  {
    id: "use",
    title: "How we use it",
    body: (
      <>
        <ul>
          <li>To run your account and show your data to you on the web and in the Gawi apps.</li>
          <li>
            To send the emails and reminders you asked for: sign-up codes, password resets, invites, the morning summary
            and reminders.
          </li>
          <li>To keep accounts safe: sign-in checks, two-step sign-in and limits on repeated attempts.</li>
          <li>To fix problems and keep the service working.</li>
          <li>To meet our legal obligations.</li>
        </ul>
        <p>
          We use your data because you asked us to provide Gawi (our agreement with you, the{" "}
          <Link href="/terms">Terms of Use</Link>), because you consented, and where we must by law. We don't read your
          content unless you ask us to, or we need to fix a problem, stop abuse or follow the law. We don't sell your
          data, use it for ads, or use it to train AI.
        </p>
      </>
    ),
  },
  {
    id: "share",
    title: "Who sees it",
    body: (
      <>
        <h3>People you share with</h3>
        <p>
          In a shared workspace, its members see what you add there. Your Personal space is only yours. If you delete
          your account, what you added to a shared workspace stays there for the others and passes to its owner.
        </p>
        <h3>Services that run Gawi for us</h3>
        <p>These companies process data only on our instructions, to provide their part of Gawi:</p>
        <ul>
          <li>Vercel: hosting, file storage and scheduled reminders (servers in Singapore).</li>
          <li>Neon: the database (Singapore).</li>
          <li>Upstash: the counters that limit repeated attempts (Singapore).</li>
          <li>Resend: sending our emails.</li>
        </ul>
        <h3>Services you choose to use</h3>
        <ul>
          <li>
            Google Gemini, only if you connect your own key: when Gawi's own Quick log reader isn't sure, and you press
            Ask Gemini, the line you typed and the names of your trackers, accounts and categories go to Google under
            your own Google account and Google's terms.
          </li>
          <li>
            Voice input: when you speak to Quick log, your browser's own speech recognition turns it into text. In some
            browsers, such as Chrome, the browser maker processes the audio.
          </li>
          <li>
            Notifications: your browser's push service (for example Google, Apple or Mozilla) carries the reminder to
            your device.
          </li>
        </ul>
        <p>
          When you search foods or convert currencies, Gawi asks Open Food Facts and Frankfurter for public data. Only
          the search or currency goes to them, never your name or account.
        </p>
        <h3>When the law requires it</h3>
        <p>
          We share data with authorities only when Philippine law requires it, and we tell you unless the law forbids
          it.
        </p>
      </>
    ),
  },
  {
    id: "where",
    title: "Where it's stored",
    body: (
      <p>
        Your data is stored in Singapore. Some of our providers are based in the United States and may process data
        there. We choose providers that protect data to a standard at least as high as the Data Privacy Act requires,
        and we remain responsible for your data when they handle it.
      </p>
    ),
  },
  {
    id: "keep",
    title: "How long we keep it",
    body: (
      <ul>
        <li>Your account and content: until you delete them or your account.</li>
        <li>Sign-in sessions: they end after 14 days, or sooner when you sign out.</li>
        <li>Email codes: 10 minutes. Counters that limit repeated attempts: minutes to hours.</li>
        <li>
          When you delete your account, we delete it and your files right away. Copies can remain in our providers'
          short-term backups and logs until those expire on their own.
        </li>
      </ul>
    ),
  },
  {
    id: "security",
    title: "How we protect it",
    body: (
      <p>
        Data travels encrypted (HTTPS). Passwords are stored only as a one-way hash, and Gemini keys are encrypted.
        Every request checks that you're allowed to see what you ask for. Files are served only after that check. You
        can turn on two-step sign-in in Settings. If a breach puts your data at risk, we'll tell you and the National
        Privacy Commission as the law requires.
      </p>
    ),
  },
  {
    id: "rights",
    title: "Your rights",
    body: (
      <>
        <p>Under the Data Privacy Act you have the right to:</p>
        <ul>
          <li>be told how your data is used (this notice);</li>
          <li>see your data and get a copy of it;</li>
          <li>have wrong or out-of-date data corrected;</li>
          <li>object to how we use it, or take back your consent;</li>
          <li>have it deleted or blocked;</li>
          <li>take it with you in a format other services can read;</li>
          <li>be compensated for damage caused by misuse of your data;</li>
          <li>complain to the National Privacy Commission.</li>
        </ul>
        <p>
          Most of these you can do yourself: edit anything in Gawi, and in Settings, then Data & account, download all
          your data as a file or delete your account. For anything else, email {mail}. We'll answer within 15 days.
        </p>
        <p>
          If you're not happy with our answer, you can complain to the National Privacy Commission at{" "}
          <a href="https://privacy.gov.ph" target="_blank" rel="noreferrer">
            privacy.gov.ph
          </a>
          .
        </p>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies",
    body: (
      <p>
        Gawi uses one cookie, to keep you signed in, plus storage in your browser for your look and a few screen
        preferences, such as recent searches. There are no advertising or tracking cookies, so there's nothing to opt
        out of.
      </p>
    ),
  },
  {
    id: "children",
    title: "Children",
    body: (
      <p>
        Gawi is for people 18 and over. Younger people may use it only with a parent's or guardian's permission. If you
        think a child gave us data without that permission, email {mail} and we'll delete it.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to this notice",
    body: (
      <p>
        If we change how we use your data, we'll update this page and its date. For big changes, we'll tell you by email
        or in Gawi before they take effect.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalDoc
      title="Privacy Notice"
      updated={LEGAL.updated}
      intro={
        <p>
          Gawi keeps your tasks, habits, food, money and notes in one place. This notice explains what we collect, why,
          who sees it, and how you stay in control of it.
        </p>
      }
      sections={sections}
    />
  );
}
