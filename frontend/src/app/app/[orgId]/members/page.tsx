import type { Metadata } from "next";
import { MembersPage } from "@/features/organizations/MembersPage";

export const metadata: Metadata = { title: "Membres" };
export default function Page() { return <MembersPage />; }
