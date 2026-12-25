import { OfflineNotice } from "@/components/common/offline-notice";
import { AppShell } from "@/components/shell/app-shell";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <AppShell>
      {children}
      <OfflineNotice />
    </AppShell>
  );
}
