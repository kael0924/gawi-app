import type { Metadata } from "next";
import { NotificationSettingsView } from "@/features/reminders/notification-settings";

export const metadata: Metadata = { title: "Notifications" };

export default function Page() {
  return <NotificationSettingsView />;
}
