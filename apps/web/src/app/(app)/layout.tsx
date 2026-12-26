import { OfflineNotice } from "@/components/common/offline-notice";
import { LevelUpDialog } from "@/components/game/level-up-dialog";
import { AppShell } from "@/components/shell/app-shell";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <AppShell>
      {children}
      <OfflineNotice />
      <LevelUpDialog />
    </AppShell>
  );
}
