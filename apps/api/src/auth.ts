import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { and, type Db, eq, inArray, schema } from "@gawi/db";
import { NAME_MAX } from "@gawi/validation";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { admin, emailOTP, haveIBeenPwned, organization, twoFactor } from "better-auth/plugins";
import { inviteMail, resetMail, verifyMail, welcomeMail } from "./emails/mails.tsx";
import { ac, adminAccess, adminRoles, roles } from "./lib/access.ts";
import { safeTimeZone } from "./lib/dates.ts";
import { removeFiles } from "./lib/files.ts";
import { inviteLink, sendMail, sendMailInBackground } from "./lib/mailer.ts";
import { createPersonalWorkspace } from "./lib/workspaces.ts";
import { avatarPathnames, pathnamesIn } from "./modules/files/service.ts";

/** Personal workspaces hold health, food and diary data: nobody else may ever join, and they can't be deleted. */
type OrgLike = Record<string, unknown> | null | undefined;
const isPersonal = (org: OrgLike) => org?.kind === "personal";
const keepPersonalPrivate = (org: OrgLike, message: string) => {
  if (isPersonal(org)) throw new APIError("FORBIDDEN", { message });
};

const PROD = process.env.NODE_ENV === "production";
/** Header the API sets itself (see app.ts) with the client IP, so Better Auth never trusts client-sent headers. */
export const CLIENT_IP_HEADER = "x-gawi-client-ip";

/** The confirmation code Better Auth sends from the sign-up endpoint itself (not a later "send me a code"). */
const fromSignUp = (request?: Request) => !!request && new URL(request.url).pathname.endsWith("/sign-up/email");

function cleanWorkspaceName(input: unknown) {
  const name = String(input ?? "").trim();
  if (!name || name.length > NAME_MAX)
    throw new APIError("BAD_REQUEST", { message: `Workspace name must be 1 to ${NAME_MAX} characters` });
  return name;
}

/**
 * Keeps client-supplied profile fields sane: a real IANA zone, a name of 1 to NAME_MAX characters, and no image
 * (no photo uploads yet; an arbitrary image URL would be shown to everyone you share with).
 */
function cleanProfile(input: Record<string, unknown>, creating: boolean) {
  const out: Record<string, unknown> = {};
  if (creating || "timezone" in input) out.timezone = safeTimeZone(input.timezone as string | undefined);
  if (creating || "name" in input) {
    const name = String(input.name ?? "").trim();
    if (!name || name.length > NAME_MAX)
      throw new APIError("BAD_REQUEST", { message: `Name must be 1 to ${NAME_MAX} characters` });
    out.name = name;
  }
  // Overwrite rather than delete: hooks' data is merged over the request.
  if (creating) out.image = null;
  else if ("image" in input) out.image = undefined;
  return out;
}

export function createAuth(db: Db) {
  const filesOf = new Map<string, string[]>();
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
        // These send email to an address the caller chooses.
        "/send-verification-email": { window: 300, max: 3 },
        "/email-otp/send-verification-otp": { window: 300, max: 3 },
        // Guessing codes: 5 tries per code, and only a few codes per window.
        "/email-otp/verify-email": { window: 300, max: 10 },
        "/organization/invite-member": { window: 3600, max: 20 },
        "/forget-password": { window: 300, max: 3 },
        "/reset-password": { window: 300, max: 5 },
        "/change-password": { window: 300, max: 5 },
        // Each of these checks the password.
        "/two-factor/enable": { window: 300, max: 5 },
        "/two-factor/disable": { window: 300, max: 5 },
        "/two-factor/generate-backup-codes": { window: 300, max: 5 },
        "/two-factor/get-totp-uri": { window: 300, max: 5 },
        "/get-session": false,
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 14, // 14 days
      updateAge: 60 * 60 * 24, // refreshed at most once a day
      freshAge: 60 * 60 * 24, // sensitive actions need a sign-in from the last day
    },
    // Needed before inviting people or joining a shared workspace (an invite goes to an address; prove you own it).
    // Confirmed with a 6-digit code (emailOTP below): sign-up sends it inside the welcome email, and Settings →
    // Profile or the sign-up code screen ask for a fresh one.
    emailVerification: {
      sendOnSignUp: true,
      // Verifying never creates a session: a code typed elsewhere must not skip sign-in (or its 2FA step).
      autoSignInAfterVerification: false,
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      // Sent without waiting, so the response takes the same time whether or not the email has an account.
      sendResetPassword: async ({ user, url }) => {
        sendMailInBackground(resetMail(user.email, url));
      },
    },
    user: {
      additionalFields: {
        timezone: { type: "string", required: false, defaultValue: "Asia/Manila", input: true },
      },
    },
    // Only our own server calls this (delete account, behind its own limit); not a public password oracle.
    // emailOTP is used only to confirm an email address: its passwordless sign-in, password reset and email
    // change would each get around the password and two-step sign-in, so they are off.
    // verify-password: server-only. The two organization reads return every member's email to any member;
    // the app's own /api/w/:id/members shows emails to owners and admins only.
    disabledPaths: [
      "/verify-password",
      "/organization/list-members",
      "/organization/get-full-organization",
      "/sign-in/email-otp",
      "/forget-password/email-otp",
      "/email-otp/request-password-reset",
      "/email-otp/reset-password",
      "/email-otp/request-email-change",
      "/email-otp/change-email",
      "/email-otp/check-verification-otp",
      // Replaced by /email-otp/send-verification-otp, which only sends to the signed-in account's own address.
      "/send-verification-email",
    ],
    hooks: {
      // "Trust this device" is not offered: enforce it here, not only by leaving it out of the UI.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path.startsWith("/two-factor/verify-") && ctx.body?.trustDevice)
          return { context: { ...ctx, body: { ...ctx.body, trustDevice: false } } };
      }),
    },
    databaseHooks: {
      user: {
        // Sign-up and /update-user both take name, image and timezone from any client: same rules for both.
        create: {
          before: async (user) => ({ data: { ...user, ...cleanProfile(user, true) } as typeof user }),
          after: async (user) => createPersonalWorkspace(db, user),
        },
        update: {
          before: async (user) => ({ data: { ...user, ...cleanProfile(user, false) } as typeof user }),
        },
        // An app admin removing someone (the person's own deletion goes through deleteAccount instead): their
        // personal workspace and its files go with them, and so does their avatar.
        delete: {
          before: async (user) => {
            const personal = await db
              .select({ id: schema.organization.id })
              .from(schema.member)
              .innerJoin(schema.organization, eq(schema.organization.id, schema.member.organizationId))
              .where(and(eq(schema.member.userId, user.id), eq(schema.organization.kind, "personal")));
            const ids = personal.map((p) => p.id);
            filesOf.set(`user:${user.id}`, [...(await pathnamesIn(db, ids)), ...(await avatarPathnames(db, user.id))]);
            if (ids.length) await db.delete(schema.organization).where(inArray(schema.organization.id, ids));
          },
          after: async (user) => {
            await removeFiles(filesOf.get(`user:${user.id}`) ?? []);
            filesOf.delete(`user:${user.id}`);
          },
        },
      },
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 10 * 60,
        allowedAttempts: 5,
        storeOTP: "hashed",
        disableSignUp: true,
        // Replaces the verification link with a code everywhere Better Auth would send one.
        overrideDefaultEmailVerification: true,
        sendVerificationOTP: async ({ email, otp, type }, ctx) => {
          // Only email confirmation; sign-in and reset codes are switched off (disabledPaths).
          if (type !== "email-verification") return;
          // Not awaited: sign-up shouldn't wait on the mail provider, or fail because of it.
          sendMailInBackground(fromSignUp(ctx?.request) ? welcomeMail(email, otp) : verifyMail(email, otp));
        },
      }),
      // Two-step sign-in with an authenticator app (TOTP) plus one-time backup codes. The secret is stored
      // encrypted; 10 wrong codes lock sign-in for 15 minutes (the plugin's built-in lockout).
      // Email codes and "trust this device" are left off for now.
      twoFactor({ issuer: "Gawi", trustDeviceMaxAge: 1 }),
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
        invitationExpiresIn: 7 * 24 * 60 * 60,
        // Email is stubbed: owners can also copy the link from the workspace's settings page.
        sendInvitationEmail: async ({ id, email }) => {
          // Names are typed by the inviter, so they stay out of the email (it goes out from Gawi's domain to an
          // address the inviter chose): the invite page shows who invited you, after you sign in.
          await sendMail(await inviteMail(email, inviteLink(id)));
        },
        organizationHooks: {
          // Names come from the client: same rule as people's names; no logo URLs (shown to every member).
          beforeCreateOrganization: async ({ organization }) => ({
            data: { ...organization, name: cleanWorkspaceName(organization.name), logo: null, metadata: undefined },
          }),
          beforeUpdateOrganization: async ({ organization }) => {
            const data: Record<string, unknown> = { ...organization, logo: undefined, metadata: undefined };
            if ("name" in organization) data.name = cleanWorkspaceName(organization.name);
            return { data };
          },
          beforeCreateInvitation: async ({ organization, inviter }) => {
            keepPersonalPrivate(
              organization,
              "Your personal workspace is private. Create a shared workspace to invite people.",
            );
            // Invites send email to any address: only accounts that proved their own address can send them.
            if (!inviter.emailVerified)
              throw new APIError("FORBIDDEN", { message: "Verify your email before inviting people." });
          },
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
          beforeDeleteOrganization: async ({ organization }) => {
            keepPersonalPrivate(organization, "Your personal workspace can't be deleted.");
            // Its files' rows go by cascade; note the stored files now and remove them once the delete is done.
            filesOf.set(organization.id, await pathnamesIn(db, [organization.id]));
          },
          afterDeleteOrganization: async ({ organization }) => {
            await removeFiles(filesOf.get(organization.id) ?? []);
            filesOf.delete(organization.id);
          },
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
