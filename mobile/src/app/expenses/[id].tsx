import { useLocalSearchParams } from "expo-router";
import { Ban, Camera, Check, FileText, ImagePlus, Send, Trash2, X } from "lucide-react-native";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Image, Pressable, RefreshControl, View } from "react-native";
import {
  keys, useAddReceipt, useCurrentOrg, useExpense, useExpenseAction, useMe, useReceipts, useRemoveReceipt, type Expense, type Receipt,
} from "@/api/queries";
import { authorizedFetch } from "@/api/client";
import { isApiError } from "@/lib/errors/api-error";
import { errorMessage } from "@/lib/errors/messages";
import { formatDate, formatDateTime } from "@/lib/formatting/dates";
import { EXPENSE_STATUS, statusOf } from "@/lib/formatting/status";
import { captureReceipt, RECEIPT_MESSAGES } from "@/receipts/capture";
import { Amount, Badge, Button, Card, ErrorNotice, Field, Loading, Screen, Signature, Text, WebLink } from "@/ui/components";
import { colors, radius, space } from "@/ui/theme";

export default function ExpenseDetail() {
  const { id, created } = useLocalSearchParams<{ id: string; created?: string }>();
  const { orgId, can } = useCurrentOrg();
  const me = useMe();
  const q = useExpense(orgId, id);
  const receipts = useReceipts(orgId, id);
  const actions = useExpenseAction(orgId, id);
  const [error, setError] = useState<unknown>(null);
  const [rejecting, setRejecting] = useState(false);
  const [overrun, setOverrun] = useState(false);
  const [reason, setReason] = useState("");

  if (q.isPending) return <Screen edges={["left", "right"]}><Loading /></Screen>;
  if (q.error) return <Screen edges={["left", "right"]}><ErrorNotice error={q.error} onRetry={() => q.refetch()} /></Screen>;
  const x = q.data;
  const author = !!me.data?.id && x.createdBy === me.data.id;
  const draftOfMine = x.status === "DRAFT" && author;
  const canDecide = x.status === "SUBMITTED" && can("EXPENSE_APPROVE") && !author;
  const canCancel = (x.status === "DRAFT" || x.status === "SUBMITTED") && (author || can("EXPENSE_APPROVE"));
  const busy = actions.submit.isPending || actions.approve.isPending || actions.reject.isPending || actions.cancel.isPending;

  async function run(fn: () => Promise<unknown>, done?: string) {
    setError(null);
    try {
      await fn();
      if (done) Alert.alert(done);
      setRejecting(false); setOverrun(false); setReason("");
    } catch (e) {
      if (isApiError(e) && e.code === "BUDGET_EXCEEDED") setOverrun(true);
      else setError(e);
    }
  }

  function submit() {
    if ((x.receiptCount ?? 0) === 0) {
      Alert.alert("Aucun justificatif", "Soumettre la dépense sans justificatif ?", [
        { text: "Ajouter une photo", style: "cancel" },
        { text: "Soumettre", onPress: () => run(() => actions.submit.mutateAsync(), "Dépense soumise pour approbation.") },
      ]);
    } else run(() => actions.submit.mutateAsync(), "Dépense soumise pour approbation.");
  }

  function cancel() {
    Alert.alert("Annuler la dépense", "La dépense sera annulée définitivement.", [
      { text: "Retour", style: "cancel" },
      { text: "Annuler la dépense", style: "destructive", onPress: () => run(() => actions.cancel.mutateAsync(), "Dépense annulée.") },
    ]);
  }

  return (
    <Screen edges={["left", "right", "bottom"]}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); receipts.refetch(); }} tintColor={colors.forest} />}>
      <View style={{ gap: space.sm }}>
        <Badge info={statusOf(EXPENSE_STATUS, x.status)} />
        <Amount minor={x.amountMinor ?? 0} currency={x.currency ?? "XOF"} variant="display" />
        <Text style={{ fontSize: 17 }}>{x.description}</Text>
        {author ? <Text variant="caption">Vous en êtes l’auteur</Text> : null}
      </View>

      {created && draftOfMine && (x.receiptCount ?? 0) === 0 ? (
        <View style={{ backgroundColor: colors.forestSoft, borderRadius: radius.md, padding: space.lg }}>
          <Text>Brouillon créé. Photographiez le justificatif, puis soumettez la dépense.</Text>
        </View>
      ) : null}
      {x.status === "SUBMITTED" && author && can("EXPENSE_APPROVE") ? (
        <View style={{ backgroundColor: "#E1ECF2", borderRadius: radius.md, padding: space.lg }}>
          <Text style={{ color: colors.info }}>Contrôle à quatre yeux : une autre personne habilitée doit approuver cette dépense.</Text>
        </View>
      ) : null}
      {error ? <ErrorNotice error={error} /> : null}

      <Receipts orgId={orgId} expense={x} editable={draftOfMine} list={receipts.data} loading={receipts.isPending} error={receipts.error} />

      {draftOfMine ? <Button title="Soumettre pour approbation" icon={Send} onPress={submit} loading={actions.submit.isPending} disabled={busy} /> : null}

      {canDecide && !rejecting && !overrun ? (
        <View style={{ gap: space.md }}>
          <Button title="Approuver" icon={Check} loading={actions.approve.isPending} disabled={busy}
            onPress={() => run(() => actions.approve.mutateAsync({}), "Dépense approuvée.")} />
          <Button title="Rejeter" kind="secondary" icon={X} disabled={busy} onPress={() => setRejecting(true)} />
        </View>
      ) : null}

      {rejecting ? (
        <Card>
          <Text variant="heading">Rejeter la dépense</Text>
          <Field label="Motif" required value={reason} onChangeText={setReason} multiline maxLength={1000} autoFocus
            hint="Communiqué à l'auteur." style={{ minHeight: 90, textAlignVertical: "top" }} />
          <Button title="Confirmer le rejet" kind="danger" loading={actions.reject.isPending} disabled={!reason.trim()}
            onPress={() => run(() => actions.reject.mutateAsync(reason.trim()), "Dépense rejetée.")} />
          <Button title="Retour" kind="ghost" onPress={() => { setRejecting(false); setReason(""); }} />
        </Card>
      ) : null}

      {overrun ? (
        <Card>
          <Text variant="heading">Dépassement de budget</Text>
          <Text variant="caption" style={{ fontSize: 14 }}>Cette approbation dépasserait le budget. Pour approuver malgré tout, indiquez la justification : elle est conservée dans le journal d’audit.</Text>
          <Field label="Justification" required value={reason} onChangeText={setReason} multiline maxLength={1000} autoFocus
            style={{ minHeight: 90, textAlignVertical: "top" }} />
          <Button title="Approuver avec dépassement" loading={actions.approve.isPending} disabled={!reason.trim()}
            onPress={() => run(() => actions.approve.mutateAsync({ acknowledgeBudgetOverrun: true, reason: reason.trim() }), "Dépense approuvée avec dépassement de budget.")} />
          <Button title="Retour" kind="ghost" onPress={() => { setOverrun(false); setReason(""); }} />
        </Card>
      ) : null}

      <Card>
        <Row label="Date de la dépense" value={formatDate(x.expenseDate)} />
        <Row label="Échéance" value={formatDate(x.dueDate)} />
        <Row label="Fournisseur" value={x.supplierName} />
        <Row label="Catégorie" value={x.categoryName} />
        <Row label="Référence de facture" value={x.invoiceReference} />
        {x.status === "PAID" ? <Row label="Paiement enregistré le" value={formatDate(x.paidOn)} /> : null}
      </Card>

      <Card>
        <Text variant="heading">Circuit d’approbation</Text>
        <Signature style={{ marginVertical: 2 }} />
        <Step label="Créée" at={x.createdAt} done />
        <Step label="Soumise" at={x.submittedAt} done={!!x.submittedAt} />
        <Step label={x.status === "REJECTED" ? "Rejetée" : "Approuvée"} at={x.decidedAt} done={!!x.decidedAt}
          note={x.decisionReason ? `Motif : ${x.decisionReason}` : x.budgetOverride ? "Avec dépassement de budget" : undefined} />
        {x.status === "PAID" ? <Step label="Payée" at={x.paidOn} done /> : null}
      </Card>

      {canCancel ? <Button title="Annuler la dépense" kind="ghost" icon={Ban} onPress={cancel} loading={actions.cancel.isPending} disabled={busy} /> : null}
      {x.status === "APPROVED" ? (
        <>
          <Text variant="caption">L’enregistrement du paiement se fait depuis l’espace web.</Text>
          <WebLink path={`/app/${orgId}/expenses/${id}`} title="Enregistrer le paiement" kind="secondary" />
        </>
      ) : null}
    </Screen>
  );
}

function Receipts({ orgId, expense, editable, list, loading, error }: {
  orgId: string; expense: Expense; editable: boolean; list?: Receipt[]; loading: boolean; error: unknown;
}) {
  const add = useAddReceipt(orgId, expense.id!);
  const remove = useRemoveReceipt(orgId, expense.id!);
  const [message, setMessage] = useState<string | null>(null);
  const count = list?.length ?? 0;

  async function capture(source: "camera" | "library") {
    setMessage(null);
    try {
      const r = await captureReceipt(source);
      if ("denied" in r) {
        setMessage(r.denied === "camera" ? "Autorisez l'accès à l'appareil photo dans les réglages du téléphone." : "Autorisez l'accès aux photos dans les réglages du téléphone.");
        return;
      }
      if ("canceled" in r) return;
      await add.mutateAsync(r.file);
    } catch (e) {
      setMessage(isApiError(e) && RECEIPT_MESSAGES[e.code] ? RECEIPT_MESSAGES[e.code]! : errorMessage(e));
    }
  }

  function confirmRemove(r: Receipt) {
    Alert.alert("Retirer le justificatif", r.fileName ?? "", [
      { text: "Retour", style: "cancel" },
      { text: "Retirer", style: "destructive", onPress: () => remove.mutate(r.id!, { onError: (e) => setMessage(errorMessage(e)) }) },
    ]);
  }

  return (
    <Card>
      <Text variant="heading">Justificatifs {count ? `(${count})` : ""}</Text>
      {loading ? <Loading /> : error ? <ErrorNotice error={error} /> : count === 0 ? (
        <Text variant="caption">Aucun justificatif joint.</Text>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.md }}>
          {list!.map((r) => (
            <View key={r.id} style={{ width: 96, gap: 4 }}>
              <ReceiptThumb orgId={orgId} receipt={r} />
              {editable ? (
                <Pressable onPress={() => confirmRemove(r)} accessibilityRole="button" accessibilityLabel={`Retirer ${r.fileName}`}
                  style={{ minHeight: 40, flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Trash2 size={14} color={colors.danger} />
                  <Text variant="caption" style={{ color: colors.danger }}>Retirer</Text>
                </Pressable>
              ) : <Text variant="caption" numberOfLines={1}>{formatDateTime(r.createdAt)}</Text>}
            </View>
          ))}
        </View>
      )}
      {message ? <Text variant="caption" style={{ color: colors.danger }} accessibilityLiveRegion="polite">{message}</Text> : null}
      {editable && count < 5 ? (
        <View style={{ gap: space.sm }}>
          <Button title={add.isPending ? "Envoi et analyse…" : "Photographier"} icon={Camera} onPress={() => capture("camera")} loading={add.isPending} />
          <Button title="Choisir une photo" kind="secondary" icon={ImagePlus} onPress={() => capture("library")} disabled={add.isPending} />
        </View>
      ) : null}
    </Card>
  );
}

/**
 * Receipt images are fetched through the authorized client (bearer + 401 retry) and shown from memory as a data URI:
 * Android's Image does not reliably send request headers, and the decrypted receipt is never written to the device.
 */
function ReceiptThumb({ orgId, receipt }: { orgId: string; receipt: Receipt }) {
  const isImage = receipt.contentType === "image/jpeg" || receipt.contentType === "image/png";
  const image = useQuery({
    queryKey: keys.scoped(orgId, "receipt-content", receipt.id),
    enabled: isImage,
    staleTime: Infinity,
    gcTime: 5 * 60_000,
    queryFn: async () => {
      const res = await authorizedFetch(`/api/v1/organizations/${orgId}/expenses/${receipt.expenseId}/receipts/${receipt.id}/content`, () => ({}));
      return `data:${receipt.contentType};base64,${toBase64(new Uint8Array(await res.arrayBuffer()))}`;
    },
  });
  const box = { width: 96, height: 120, borderRadius: radius.sm, backgroundColor: colors.ivory, borderWidth: 1, borderColor: colors.line, overflow: "hidden" as const };
  if (!isImage || !image.data) {
    return (
      <View style={[box, { alignItems: "center", justifyContent: "center", padding: 6 }]}>
        {isImage && image.isPending ? <Loading /> : <FileText size={26} color={colors.goldInk} />}
        {isImage && image.isPending ? null : <Text variant="caption" numberOfLines={2} style={{ textAlign: "center", fontSize: 11 }}>{receipt.fileName}</Text>}
      </View>
    );
  }
  return <Image accessibilityLabel={`Justificatif ${receipt.fileName}`} style={box} resizeMode="cover" source={{ uri: image.data }} />;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.lg, paddingVertical: 6 }}>
      <Text variant="caption" style={{ fontSize: 14 }}>{label}</Text>
      <Text style={{ fontSize: 14, flexShrink: 1, textAlign: "right" }} selectable>{value || "Non renseigné"}</Text>
    </View>
  );
}

function Step({ label, at, done, note }: { label: string; at?: string | null; done: boolean; note?: string }) {
  return (
    <View style={{ flexDirection: "row", gap: space.md, paddingVertical: 4 }}>
      <View style={{ width: 10, height: 10, marginTop: 6, transform: [{ rotate: "45deg" }], backgroundColor: done ? colors.gold : colors.line }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, color: done ? colors.ink : colors.muted }}>{label}</Text>
        {at ? <Text variant="caption">{at.length > 10 ? formatDateTime(at) : formatDate(at)}</Text> : null}
        {note ? <Text variant="caption">{note}</Text> : null}
      </View>
    </View>
  );
}

