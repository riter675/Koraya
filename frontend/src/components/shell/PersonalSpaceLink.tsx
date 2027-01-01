"use client";
import { Wallet } from "lucide-react";
import Link from "next/link";
import { LinkPending } from "@/components/ui/LinkPending";
import { useSession } from "@/features/session/useSession";

/** The way from a company workspace to KORAYA Personnel, shown only when the backend offers it (features.personalSpace). */
export function PersonalSpaceLink() {
  const session = useSession();
  if (session.data?.user?.features?.personalSpace !== true) return null;
  return (
    <Link href="/app/personnel" className="flex items-center gap-2.5 min-h-11 lg:min-h-10 rounded-sm px-2.5 py-2 text-sm text-shell-muted transition-colors duration-[var(--duration-micro)] hover:bg-shell-hover hover:text-shell-ink">
      <Wallet aria-hidden className="size-4" />Mon espace Personnel<LinkPending />
    </Link>
  );
}
