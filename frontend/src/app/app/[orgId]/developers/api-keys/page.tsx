import type { Metadata } from "next";
import { ApiKeysPage } from "@/features/developers/ApiKeysPage";

export const metadata: Metadata = { title: "Clés d'API" };
export default function Page() { return <ApiKeysPage />; }
