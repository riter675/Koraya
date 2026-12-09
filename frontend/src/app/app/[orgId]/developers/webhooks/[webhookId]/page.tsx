import type { Metadata } from "next";
import { WebhookDetail } from "@/features/developers/WebhookDetail";

export const metadata: Metadata = { title: "Webhook" };
export default function Page() { return <WebhookDetail />; }
