import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { createDb, type Db, schema } from "@gawi/db";
import { NAME_MAX } from "@gawi/validation";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { admin, haveIBeenPwned, organization } from "better-auth/plugins";
import { ac, adminAccess, adminRoles, roles } from "./lib/access.ts";
import { safeTimeZone } from "./lib/dates.ts";
import { createPersonalWorkspace } from "./lib/workspaces.ts";

/** Personal workspaces hold health, food and diary data: nobody else may ever join, and they can't be deleted. */
type OrgLike = Record<string, unknown> | null | undefined;
const isPersonal = (org: OrgLike) => org?.kind === "personal";
const keepPersonalPrivate = (org: OrgLike, message: string) => {
  if (isPersonal(org)) throw new APIError("FORBIDDEN", { message });
};

const PROD = process.env.NODE_ENV === "production";
/** Header the API sets itself (see app.ts) with the client IP, so Better Auth never trusts client-sent headers. */
export const CLIENT_IP_HEADER = "x-gawi-client-ip";

export function createAuth(db: Db) {
  // Fail closed: production must have a real secret and an https URL (so cookies get Secure + __Secure-).
  if (PROD && (!process.env.BETTER_AUTH_SECRET || !process.env.BETTER_AUTH_URL?.startsWith("https://")))
    throw new Error("BETTER_AUTH_SECRET and an https BETTER_AUTH_URL are required in production");
  // Without a header the edge overwrites, client IPs (and so IP rate limits) could be faked.
  if (PROD && !process.env.TRUSTED_IP_HEADER)
    throw new Error("TRUSTED_IP_HEADER is required in production (e.g. x-real-ip on Vercel)");
  const auth = betterAuth({
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: [process.env.BETTER_AUTH_URL ?? "http://localhost:3000"],
    database: drizzleAdapter(db, { provider: "pg", schema }),
    advanced: {
      database: { generateId: "uuid" },
      useSecureCookies: PROD,
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
    // On in production (and with RATE_LIMIT=1 locally; off by default so local test runs can sign up many users).
    // Stored in Postgres so limits survive restarts and apply across instances.
    rateLimit: {
      enabled: PROD || process.env.RATE_LIMIT === "1",
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 3 },
        "/request-password-reset": { window: 300, max: 3 },
        "/forget-password": { window: 300, max: 3 },
        "/reset-password": { window: 300, max: 5 },
        "/change-password": { window: 300, max: 5 },
        "/get-session": false,
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 14, // 14 days
      updateAge: 60 * 60 * 24, // refreshed at most once a day
      freshAge: 60 * 60 * 24, // sensitive actions need a sign-in from the last day
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      // No email provider yet (needs approval). Locally the link is logged; elsewhere nothing is sent and
      // the response stays the same, so the endpoint can't be used to find out which emails have accounts.
      sendResetPassword: async ({ user, url }) => {
        if (process.env.NODE_ENV === "development")
          console.info(`[dev email] reset password for ${user.email}: ${url}`);
        else console.warn("[email] password reset requested but email delivery is not configured");
      },
    },
    user: {
      additionalFields: {
        timezone: { type: "string", required: false, defaultValue: "Asia/Manila", input: true },
      },
    },
    databaseHooks: {
      user: {
        // Timezone is user input: keep only real IANA zones.
        create: {
          before: async (user) => ({ data: { ...user, timezone: safeTimeZone(user.timezone as string | undefined) } }),
          after: async (user) => createPersonalWorkspace(db, user),
        },
        update: {
          // Better Auth's /update-user takes name, image and timezone from any client: keep them sane.
          before: async (user) => {
            const data: Record<string, unknown> = { ...user };
            if ("timezone" in data) data.timezone = safeTimeZone(data.timezone as string | undefined);
            if ("name" in data) {
              const name = String(data.name ?? "").trim();
              if (!name || name.length > NAME_MAX)
                throw new APIError("BAD_REQUEST", { message: `Name must be 1 to ${NAME_MAX} characters` });
              data.name = name;
            }
            // No photo uploads yet; an arbitrary image URL would be shown to everyone you share with.
            if ("image" in data) data.image = undefined; // merged over the request, so overwrite, not delete
            return { data: data as typeof user };
          },
        },
      },
    },
    plugins: [
      // Rejects passwords found in known breaches (k-anonymity: only a 5-char hash prefix leaves the server).
      haveIBeenPwned({
        enabled: PROD,
        customPasswordCompromisedMessage: "This password has appeared in a data breach. Please choose another.",
      }),
      organization({
        ac,
        roles,
        organizationLimit: 10,
        membershipLimit: 20,
        invitationLimit: 50,
        requireEmailVerificationOnInvitation: true,
        organizationHooks: {
          beforeCreateInvitation: async ({ organization }) =>
            keepPersonalPrivate(
              organization,
              "Your personal workspace is private. Create a shared workspace to invite people.",
            ),
          beforeAcceptInvitation: async ({ organization, user }) => {
            keepPersonalPrivate(organization, "This workspace is private.");
            // Otherwise anyone could sign up with the invitee's address and take their seat.
            if (!user.emailVerified)
              throw new APIError("FORBIDDEN", { message: "Verify your email before joining a workspace." });
          },
          beforeAddMember: async ({ organization }) => keepPersonalPrivate(organization, "This workspace is private."),
          beforeRemoveMember: async ({ organization }) =>
            keepPersonalPrivate(organization, "You can't leave your personal workspace."),
          beforeUpdateMemberRole: async ({ organization }) =>
            keepPersonalPrivate(organization, "Roles can't change in a personal workspace."),
          beforeDeleteOrganization: async ({ organization }) =>
            keepPersonalPrivate(organization, "Your personal workspace can't be deleted."),
        },
        schema: {
          organization: {
            additionalFields: {
              // "personal" (one per user, created at signup) or "shared"
              kind: { type: "string", required: false, defaultValue: "shared", input: false },
            },
          },
        },
      }),
      admin({ ac: adminAccess, roles: adminRoles }),
    ],
  });
  return auth;
}

export type Auth = ReturnType<typeof createAuth>;

// Used by the Better Auth CLI to generate the Drizzle schema.
export const auth = createAuth(createDb(process.env.DATABASE_URL ?? "postgres://localhost:5432/gawi_dev"));
