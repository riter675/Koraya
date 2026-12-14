import { EmptyState } from "@/components/personal/States";

export default function PersonalAnalyse() {
  return (
    <div className="ps-stack" data-gap="20">
      <h1 className="ps-title">Analyse</h1>
      <EmptyState title="Bientôt ici" text="Cet écran arrive avec le lot P3.5." />
    </div>
  );
}
