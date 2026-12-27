import type { Metadata } from "next";
import Link from "next/link";
import { LegalDoc, type LegalSection } from "@/components/legal-doc";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms of Use" };

const mail = <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>;

const sections: LegalSection[] = [
  {
    id: "agreement",
    title: "This agreement",
    body: (
      <p>
        These terms are an agreement between you and <strong>{LEGAL.operator}</strong>, which runs Gawi. By creating an
        account or using Gawi, you agree to them. Our <Link href="/privacy">Privacy Notice</Link> explains how we handle
        your data.
      </p>
    ),
  },
  {
    id: "who",
    title: "Who can use Gawi",
    body: (
      <p>
        You must be 18 or over, or have a parent's or guardian's permission. One person per account. You may not use
        Gawi if we've closed your account before for breaking these terms.
      </p>
    ),
  },
  {
    id: "account",
    title: "Your account",
    body: (
      <p>
        Give a real email address you can reach, keep your password to yourself, and tell us at {mail} if you think
        someone else got into your account. You're responsible for what happens under your account. We recommend turning
        on two-step sign-in in Settings.
      </p>
    ),
  },
  {
    id: "content",
    title: "Your content",
    body: (
      <>
        <p>
          What you put in Gawi stays yours. You let us store, copy and show it only as needed to run Gawi for you and
          the people you share a workspace with. You can download it or delete it any time in Settings, then Data &
          account.
        </p>
        <p>
          In a shared workspace, the other members can see and change what's in it, and its owner decides who's in. What
          you add there stays with the workspace if you leave or delete your account.
        </p>
      </>
    ),
  },
  {
    id: "rules",
    title: "Fair use",
    body: (
      <>
        <p>Don't use Gawi to:</p>
        <ul>
          <li>break the law or anyone's rights, including their privacy;</li>
          <li>upload anything harmful, such as malware, or content that exploits or harms others;</li>
          <li>harass people, or invite people who didn't ask to be invited;</li>
          <li>get into accounts or data that aren't yours, or test our security without our written permission;</li>
          <li>overload the service, scrape it, or get around its limits.</li>
        </ul>
      </>
    ),
  },
  {
    id: "advice",
    title: "Not professional advice",
    body: (
      <p>
        Calorie counts, nutrition figures, currency rates and money summaries in Gawi are estimates to help you keep
        track. They can be wrong. They aren't medical, nutritional, financial or tax advice. Check anything important
        with a qualified professional.
      </p>
    ),
  },
  {
    id: "others",
    title: "Other services",
    body: (
      <p>
        Some features use services run by others, such as Google Gemini when you connect your own key. Their terms apply
        to your use of them, and any limits or costs on your own Google account are yours. We aren't responsible for
        those services.
      </p>
    ),
  },
  {
    id: "service",
    title: "The service",
    body: (
      <p>
        Gawi is free for now. We'll keep improving it, which means features may change, and we may add paid options
        later; we'll tell you before anything you use starts to cost money. We work to keep Gawi running and your data
        safe, but we can't promise it will always be available or free of errors. Download a copy of anything you can't
        afford to lose.
      </p>
    ),
  },
  {
    id: "liability",
    title: "Limits on our responsibility",
    body: (
      <p>
        We provide Gawi as it is. As far as Philippine law allows, we aren't liable for indirect losses, lost data or
        lost profits from using Gawi or not being able to use it. Nothing in these terms takes away rights you have by
        law, including under the Consumer Act of the Philippines and the Data Privacy Act, or limits liability for
        fraud, gross negligence or willful misconduct.
      </p>
    ),
  },
  {
    id: "ending",
    title: "Ending your use",
    body: (
      <p>
        You can delete your account any time in Settings, then Data & account. We may suspend or close an account that
        breaks these terms or puts others at risk. Unless it's urgent or the law prevents it, we'll tell you why first
        and give you a chance to download your data. If we ever shut Gawi down, we'll give at least 30 days' notice.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to these terms",
    body: (
      <p>
        We'll update this page and its date when these terms change. For big changes, we'll tell you by email or in Gawi
        before they take effect. If you keep using Gawi after that, the new terms apply. If you don't agree, you can
        delete your account.
      </p>
    ),
  },
  {
    id: "law",
    title: "Law and contact",
    body: (
      <p>
        Philippine law governs these terms. If something goes wrong, email us first at {mail} and we'll try to fix it
        together. If we can't, the courts of the Philippines will decide.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalDoc
      title="Terms of Use"
      updated={LEGAL.updated}
      intro={<p>The rules for using Gawi, written to be read. If anything is unclear, email {mail}.</p>}
      sections={sections}
    />
  );
}
