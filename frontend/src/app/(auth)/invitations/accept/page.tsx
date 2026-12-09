import type { Metadata } from "next";
import { AcceptInvitation } from "@/features/auth/AcceptInvitation";

export const metadata: Metadata = { title: "Invitation", robots: { index: false }, referrer: "no-referrer" };

export default function Page() {
  return <AcceptInvitation />;
}
