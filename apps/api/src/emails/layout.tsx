// The one frame every Gawi email uses. Inline styles and tables only: email clients ignore most CSS, flexbox,
// SVG and dark-mode selectors. Colours are the app's own tokens (globals.css), contrast-checked on white.
import type { ReactNode } from "react";
import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from "react-email";

export const C = {
  page: "#f4f4f5",
  card: "#ffffff",
  ink: "#18181b",
  text: "#3f3f46",
  muted: "#67676f",
  border: "#e4e4e7",
  // Habit-grid greens, from the mark.
  g1: "#0e4429",
  g2: "#26a641",
  g3: "#39d353",
  g4: "#4ae168",
  empty: "#ebedf0",
};
const FONT = "Geist, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export const webUrl = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

/**
 * A week of habit squares, Gawi's motif: filled up to `filled` days, the rest empty. Table cells with a
 * background colour, the only way a coloured block renders in every client.
 */
export function WeekStrip({ filled = 7, size = 10 }: { filled?: number; size?: number }) {
  const shades = [C.g2, C.g3, C.g1, C.g4, C.g3, C.g2, C.g4];
  return (
    <table role="presentation" cellPadding={0} cellSpacing={0} style={{ borderCollapse: "separate", borderSpacing: 3 }}>
      <tbody>
        <tr>
          {shades.map((c, i) => (
            <td
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed row of seven days
              key={i}
              width={size}
              height={size}
              style={{
                width: size,
                height: size,
                borderRadius: 2,
                backgroundColor: i < filled ? c : C.empty,
                fontSize: 0,
                lineHeight: 0,
              }}
            >
              &nbsp;
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

export function GawiEmail({
  preview,
  heading,
  children,
  footnote,
}: {
  preview: string;
  heading: string;
  children: ReactNode;
  /** Why this email was sent, in one line. */
  footnote: string;
}) {
  return (
    <Html lang="en">
      <Head>
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
      </Head>
      <Body style={{ backgroundColor: C.page, margin: 0, padding: "32px 12px", fontFamily: FONT }}>
        <Preview>{preview}</Preview>
        <Container style={{ maxWidth: 520, margin: "0 auto" }}>
          <Section style={{ padding: "0 4px 16px" }}>
            <Row>
              <Column style={{ width: 36, verticalAlign: "middle" }}>
                <Img
                  src={`${webUrl()}/email/gawi-mark.png`}
                  width={28}
                  height={28}
                  alt="Gawi"
                  style={{ borderRadius: 7, display: "block" }}
                />
              </Column>
              <Column style={{ verticalAlign: "middle" }}>
                <Text style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: -0.3, color: C.ink }}>
                  gawi
                </Text>
              </Column>
            </Row>
          </Section>
          <Section
            style={{
              backgroundColor: C.card,
              border: `1px solid ${C.border}`,
              borderRadius: 12,
              padding: "28px 28px 24px",
            }}
          >
            <Heading
              as="h1"
              style={{
                margin: "0 0 12px",
                fontSize: 22,
                lineHeight: "28px",
                fontWeight: 600,
                letterSpacing: -0.4,
                color: C.ink,
              }}
            >
              {heading}
            </Heading>
            {children}
          </Section>
          <Section style={{ padding: "18px 4px 0" }}>
            <WeekStrip filled={7} size={8} />
            <Text style={{ margin: "10px 0 0", fontSize: 12, lineHeight: "18px", color: C.muted }}>{footnote}</Text>
            <Text style={{ margin: "4px 0 0", fontSize: 12, lineHeight: "18px", color: C.muted }}>
              Gawi, one small habit at a time ·{" "}
              <Link href={webUrl()} style={{ color: C.muted, textDecoration: "underline" }}>
                {webUrl().replace(/^https?:\/\//, "")}
              </Link>
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export function P({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return (
    <Text style={{ margin: "0 0 14px", fontSize: 15, lineHeight: "24px", color: muted ? C.muted : C.text }}>
      {children}
    </Text>
  );
}

/** The one action. The raw link follows underneath for clients that block buttons. */
export function Action({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Section style={{ margin: "6px 0 18px" }}>
      <Button
        href={href}
        style={{
          backgroundColor: C.ink,
          color: "#fafafa",
          borderRadius: 8,
          padding: "11px 18px",
          fontSize: 14,
          fontWeight: 500,
          textDecoration: "none",
          boxSizing: "border-box",
          display: "inline-block",
        }}
      >
        {children}
      </Button>
      <Text style={{ margin: "12px 0 0", fontSize: 12, lineHeight: "18px", color: C.muted, wordBreak: "break-all" }}>
        Or paste this into your browser:{" "}
        <Link href={href} style={{ color: C.muted }}>
          {href}
        </Link>
      </Text>
    </Section>
  );
}

export const Divider = () => <Hr style={{ border: "none", borderTop: `1px solid ${C.border}`, margin: "18px 0" }} />;
