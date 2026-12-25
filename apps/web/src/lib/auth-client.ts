import { createAuthClient } from "better-auth/react";

// Same origin: Next rewrites /api/auth/* to the API.
export const authClient = createAuthClient();
