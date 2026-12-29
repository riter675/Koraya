import { AccountDetail } from "@/features/personal/screens/AccountDetail";

/** The account id is only a lookup key: the backend authorizes every read (space membership, RLS). */
export default async function PersonalAccount({ params }: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await params;
  return <AccountDetail accountId={accountId} />;
}
