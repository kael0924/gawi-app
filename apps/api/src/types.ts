import type { Db } from "@gawi/db";
import type { Auth } from "./auth.ts";
import type { WorkspaceRole } from "./lib/workspaces.ts";

type Session = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;

export type AppEnv = {
  Variables: {
    db: Db;
    auth: Auth;
    user: Session["user"] | null;
    session: Session["session"] | null;
    workspace: { id: string; role: WorkspaceRole; kind: "personal" | "shared" };
  };
};
