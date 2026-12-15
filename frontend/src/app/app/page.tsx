"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { PageLoader } from "@/components/ui/PageLoader";
import { useOrganizations } from "@/features/organizations/useOrganization";
import { useSession } from "@/features/session/useSession";

/**
 * Entry of the workspace: the caller's first organization. With none, KORAYA Personnel when the server turns it on for
 * this person (features.personalSpace, decision D3; the business list never includes a personal space, ADR-0024),
 * otherwise the creation page.
 */
export default function AppIndex() {
  const { data, error, refetch } = useOrganizations();
  const session = useSession();
  const router = useRouter();
  const personal = session.data?.user?.features?.personalSpace === true;
  useEffect(() => {
    if (!data) return;
    if (data.length > 0 && data[0]?.id) router.replace(`/app/${data[0].id}`);
    else if (session.isPending) return;
    else router.replace(personal ? "/app/personnel" : "/app/organizations/new");
  }, [data, personal, session.isPending, router]);
  if (error) return <main id="main" className="mx-auto max-w-xl p-8"><ErrorPanel error={error} onRetry={() => void refetch()} /></main>;
  return <main id="main"><PageLoader label="Ouverture de votre espace…" /></main>;
}
