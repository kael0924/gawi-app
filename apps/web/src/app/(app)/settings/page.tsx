import type { Metadata } from "next";
import { ProfileView } from "@/features/settings/profile";
import { SettingsList } from "@/features/settings/settings-nav";

export const metadata: Metadata = { title: "Settings" };

/** Phones get the list; desktop shows Profile beside the menu. */
export default function Page() {
  return (
    <>
      <div className="md:hidden">
        <SettingsList />
      </div>
      <div className="hidden md:block">
        <ProfileView />
      </div>
    </>
  );
}
