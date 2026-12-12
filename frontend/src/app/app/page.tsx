"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { PageLoader } from "@/components/ui/PageLoader";
import { useOrganizations } from "@/features/organizations/useOrganization";

/** Entry of the workspace: the caller's first organization, or the creation page when there is none. */
export default function AppIndex() {
  const { data, error, refetch } = useOrganizations();
  const router = useRouter();
  useEffect(() => {
    if (!data) return;
    router.replace(data.length > 0 && data[0]?.id ? `/app/${data[0].id}` : "/app/organizations/new");
  }, [data, router]);
  if (error) return <main id="main" className="mx-auto max-w-xl p-8"><ErrorPanel error={error} onRetry={() => void refetch()} /></main>;
  return <main id="main"><PageLoader label="Ouverture de votre espace…" /></main>;
}
