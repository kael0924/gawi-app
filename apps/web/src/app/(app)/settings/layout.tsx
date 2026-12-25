import type { ReactNode } from "react";
import { SettingsMenu } from "@/features/settings/settings-nav";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-8 md:grid-cols-[13rem_minmax(0,1fr)]">
      <aside className="hidden md:block">
        <div className="sticky top-20">
          <SettingsMenu />
        </div>
      </aside>
      <div className="min-w-0 max-w-2xl">{children}</div>
    </div>
  );
}
