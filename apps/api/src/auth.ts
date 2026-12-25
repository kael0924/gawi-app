import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { createDb, type Db, schema } from "@gawi/db";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { admin, organization } from "better-auth/plugins";
import { ac, adminAccess, adminRoles, roles } from "./lib/access.ts";
import { safeTimeZone } from "./lib/dates.ts";
import { createPersonalWorkspace } from "./lib/workspaces.ts";

/** Personal workspaces hold health, food and diary data: nobody else may ever join, and they can't be deleted. */
type OrgLike = Record<string, unknown> | null | undefined;
const isPersonal = (org: OrgLike) => org?.kind === "personal";
const keepPersonalPrivate = (org: OrgLike, message: string) => {
  if (isPersonal(org)) throw new APIError("FORBIDDEN", { message });
};

export function createAuth(db: Db) {
  const auth = betterAuth({
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: [process.env.BETTER_AUTH_URL ?? "http://localhost:3000"],
    database: drizzleAdapter(db, { provider: "pg", schema }),
    advanced: { database: { generateId: "uuid" } },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      // Phase 1 runs locally: emails are logged, not sent (no Resend until approved).
      sendResetPassword: async ({ user, url }) => {
        // No email provider yet. Never log reset links outside local development.
        if (process.env.NODE_ENV !== "development") throw new Error("Password reset email delivery is not configured");
        console.info(`[dev email] reset password for ${user.email}: ${url}`);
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
          before: async (user) =>
            "timezone" in user
              ? { data: { ...user, timezone: safeTimeZone(user.timezone as string | undefined) } }
              : { data: user },
        },
      },
    },
    plugins: [
      organization({
        ac,
        roles,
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
