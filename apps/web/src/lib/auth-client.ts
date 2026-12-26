import { emailOTPClient, organizationClient, twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// Same origin: Next rewrites /api/auth/* to the API. Sign-in handles the two-step hand-off itself (auth-form).
export const authClient = createAuthClient({ plugins: [twoFactorClient(), organizationClient(), emailOTPClient()] });
