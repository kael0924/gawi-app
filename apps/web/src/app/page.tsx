import { redirect } from "next/navigation";

// proxy.ts sends signed-in users to /today and others to /sign-in; this is a fallback.
export default function Home() {
  redirect("/today");
}
