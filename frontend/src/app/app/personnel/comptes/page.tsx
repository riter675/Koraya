import { EmptyState } from "@/components/personal/States";

export default function PersonalComptes() {
  return (
    <div className="ps-stack" data-gap="20">
      <h1 className="ps-title">Comptes</h1>
      <EmptyState title="Bientôt ici" text="Cet écran arrive avec le lot P3.2." />
    </div>
  );
}
