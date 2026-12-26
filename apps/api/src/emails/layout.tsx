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

const SHADES = [C.g3, C.g2, C.g4, C.g3, C.g1, C.g4, C.g2, C.g3];

/**
 * A week of habit squares, Gawi's motif: filled up to `filled` days, the rest empty. Table cells with a
 * background colour, the only way a coloured block renders in every client.
 */
export function WeekStrip({ filled = 7, size = 10 }: { filled?: number; size?: number }) {
  return <Squares rows={["XXXXXXX".slice(0, filled).padEnd(7, ".")]} size={size} gap={3} empty={C.empty} />;
}

/**
 * A small picture drawn in habit squares, like the app's status art. X is lit (greens), o is dim, . is empty.
 * Tables, because email clients drop SVG.
 */
export function Squares({
  rows,
  size = 12,
  gap = 4,
  empty = "#27272a",
  dim = "#52525b",
}: {
  rows: string[];
  size?: number;
  gap?: number;
  empty?: string;
  dim?: string;
}) {
  let lit = 0;
  return (
    <table
      role="presentation"
      cellPadding={0}
      cellSpacing={gap}
      style={{ borderCollapse: "separate", margin: "0 auto" }}
    >
      <tbody>
        {rows.map((row, y) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed picture
          <tr key={y}>
            {[...row].map((ch, x) => (
              <td
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed picture
                key={x}
                width={size}
                height={size}
                style={{
                  width: size,
                  height: size,
                  borderRadius: Math.round(size / 4),
                  backgroundColor: ch === "X" ? SHADES[lit++ % SHADES.length] : ch === "o" ? dim : empty,
                  fontSize: 0,
                  lineHeight: 0,
                }}
              >
                &nbsp;
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Pictures for the top of each email, 11 by 7 squares. */
export const ART = {
  hi: ["..X.....X..", "..X........", "..X.....X..", "..XXX...X..", "..X..X..X..", "..X..X..X..", "..X..X..X.."],
  mail: ["XXXXXXXXXXX", "XX.......XX", "X.X.....X.X", "X..X...X..X", "X...XXX...X", "X.........X", "XXXXXXXXXXX"],
  key: ["...........", ".XXX.......", "X...X......", "X...XXXXXXX", "X...X..X.X.", ".XXX...X.X.", "..........."],
  two: ["..XX...oo..", "..XX...oo..", "...........", ".XXXX.oooo.", ".XXXX.oooo.", ".XXXX.oooo.", "..........."],
  heart: ["..oo...oo..", ".oooo.oooo.", ".ooooooooo.", ".ooooooooo.", "..ooooooo..", "...ooXoo...", "....ooo...."],
  sun: ["...........", ".....X.....", "..X.....X..", "....XXX....", "...XXXXX...", "XXXXXXXXXXX", "..........."],
} satisfies Record<string, string[]>;

export function GawiEmail({
  preview,
  art,
  heading,
  children,
  footnote,
}: {
  preview: string;
  /** The picture at the top, from ART. */
  art: string[];
  heading: string;
  children: ReactNode;
  /** Why this email was sent, in one short line. */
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
        <Container style={{ maxWidth: 480, margin: "0 auto" }}>
          <Section
            style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 16, overflow: "hidden" }}
          >
            <Section style={{ backgroundColor: C.ink, padding: "36px 24px 32px", textAlign: "center" }}>
              <Squares rows={art} />
            </Section>
            <Section style={{ padding: "28px 32px 30px" }}>
              <Heading
                as="h1"
                style={{
                  margin: "0 0 10px",
                  fontSize: 28,
                  lineHeight: "34px",
                  fontWeight: 600,
                  letterSpacing: -0.7,
                  color: C.ink,
                }}
              >
                {heading}
              </Heading>
              {children}
            </Section>
          </Section>
          <Section style={{ padding: "18px 8px 0" }}>
            <Row>
              <Column style={{ width: 28, verticalAlign: "middle" }}>
                <Img
                  src={`${webUrl()}/email/gawi-mark.png`}
                  width={20}
                  height={20}
                  alt="Gawi"
                  style={{ borderRadius: 5, display: "block" }}
                />
              </Column>
              <Column style={{ verticalAlign: "middle" }}>
                <Text style={{ margin: 0, fontSize: 12, lineHeight: "18px", color: C.muted }}>
                  {footnote}{" "}
                  <Link href={webUrl()} style={{ color: C.muted, textDecoration: "underline" }}>
                    {webUrl().replace(/^https?:\/\//, "")}
                  </Link>
                </Text>
              </Column>
            </Row>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export function P({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return (
    <Text
      style={{
        margin: "0 0 16px",
        fontSize: muted ? 13 : 16,
        lineHeight: muted ? "20px" : "25px",
        color: muted ? C.muted : C.text,
      }}
    >
      {children}
    </Text>
  );
}

/** A one-time code, one big digit per square, so it reads at a glance and is easy to type. */
export function Code({ code }: { code: string }) {
  return (
    <Section style={{ margin: "6px 0 18px" }}>
      <table role="presentation" cellPadding={0} cellSpacing={6} style={{ borderCollapse: "separate", marginLeft: -6 }}>
        <tbody>
          <tr>
            {[...code].map((d, i) => (
              <td
                // biome-ignore lint/suspicious/noArrayIndexKey: digits of a fixed code
                key={i}
                width={46}
                height={56}
                align="center"
                style={{
                  width: 46,
                  height: 56,
                  borderRadius: 10,
                  backgroundColor: "#f0fdf4",
                  border: `1px solid ${C.g2}`,
                  fontSize: 28,
                  fontWeight: 600,
                  color: C.ink,
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
                }}
              >
                {d}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

/** The one action. The raw link follows underneath for clients that block buttons. */
export function Action({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Section style={{ margin: "8px 0 20px" }}>
      <Button
        href={href}
        style={{
          backgroundColor: C.ink,
          color: "#fafafa",
          borderRadius: 10,
          padding: "14px 22px",
          fontSize: 15,
          fontWeight: 500,
          textDecoration: "none",
          boxSizing: "border-box",
          display: "inline-block",
        }}
      >
        {children}
      </Button>
      <Text style={{ margin: "12px 0 0", fontSize: 12, lineHeight: "18px", color: C.muted, wordBreak: "break-all" }}>
        Button not working?{" "}
        <Link href={href} style={{ color: C.muted }}>
          {href}
        </Link>
      </Text>
    </Section>
  );
}
