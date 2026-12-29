import { OperationDetail } from "@/features/personal/screens/OperationDetail";

/** The operation id is only a lookup key: the backend authorizes every read and change (space membership, RLS). */
export default async function PersonalOperation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OperationDetail id={id} />;
}
