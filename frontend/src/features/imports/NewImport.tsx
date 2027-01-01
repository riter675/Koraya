"use client";
import { formatFileSize } from "@/lib/formatting/file-size";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, UploadCloud } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/DataTable";
import { Disclosure } from "@/components/ui/Disclosure";
import { FormError } from "@/components/ui/ErrorPanel";
import { SelectField, TextField } from "@/components/ui/Field";
import { useAccounts } from "@/features/financial-data/queries";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, bffFetch, newIdempotencyKey, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { cx } from "@/lib/cx";
import { focusInvalid } from "@/lib/focusInvalid";
import { formatRelative } from "@/lib/formatting/dates";
import { guessMapping, previewFile, reuseMapping, type CsvPreview } from "./csvPreview";

const MAX_BYTES = 10 * 1024 * 1024;
type Field = "bookingDate" | "valueDate" | "amount" | "debit" | "credit" | "currency" | "description" | "reference" | "type";
const FIELDS: { key: Field; label: string; required?: boolean; hint?: string }[] = [
  { key: "bookingDate", label: "Date d'opération", required: true },
  { key: "description", label: "Libellé", required: true },
  { key: "amount", label: "Montant signé", hint: "Une seule colonne, négative pour les sorties. Sinon, utilisez Débit / Crédit." },
  { key: "debit", label: "Débit (sorties)" },
  { key: "credit", label: "Crédit (entrées)" },
  { key: "valueDate", label: "Date de valeur" },
  { key: "reference", label: "Référence de l'opération", hint: "Améliore la détection des doublons et le rapprochement." },
  { key: "currency", label: "Devise", hint: "Si absente, la devise du compte s'applique." },
  { key: "type", label: "Type d'opération" },
];
/** Columns every statement needs; the others improve the result without being required, and start folded. */
const MAIN: ReadonlySet<Field> = new Set(["bookingDate", "description", "amount", "debit", "credit"]);
const DATE_FORMATS: [string, string][] = [
  ["yyyy-MM-dd", "2026-12-31"], ["dd/MM/yyyy", "31/12/2026"], ["dd-MM-yyyy", "31-12-2026"], ["dd.MM.yyyy", "31.12.2026"],
  ["MM/dd/yyyy", "12/31/2026 (mois d'abord)"], ["yyyy/MM/dd", "2026/12/31"], ["d/M/yyyy", "1/2/2026 (sans zéro)"],
];

export function NewImport() {
  const { orgId } = useOrganization();
  const accounts = useAccounts(orgId);
  const router = useRouter();
  const qc = useQueryClient();
  const params = useSearchParams();
  const [accountId, setAccountId] = useState(params.get("account") ?? ""); // from « Importer » beside an account
  const [file, setFile] = useState<File | null>(null);
  const [encoding, setEncoding] = useState<"UTF-8" | "WINDOWS-1252">("UTF-8");
  // The preview belongs to one file and encoding; a stale one is never shown.
  const [previewState, setPreviewState] = useState<{ file: File; encoding: string; data: CsvPreview } | null>(null);
  const [mapping, setMapping] = useState<Record<Field, string>>({ bookingDate: "", valueDate: "", amount: "", debit: "", credit: "", currency: "", description: "", reference: "", type: "" });
  const [dateFormat, setDateFormat] = useState("yyyy-MM-dd");
  const [decimalSeparator, setDecimalSeparator] = useState<"." | ",">(".");
  const [allowPartial, setAllowPartial] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  // One key per intent: retrying the same submission reuses it, changing the file or mapping makes a new one.
  const idemKey = useRef(newIdempotencyKey());
  const isXlsx = file?.name.toLowerCase().endsWith(".xlsx") ?? false;
  const preview = previewState && !isXlsx && previewState.file === file && previewState.encoding === encoding ? previewState.data : null;

  useEffect(() => { idemKey.current = newIdempotencyKey(); }, [file, mapping, accountId, allowPartial, dateFormat, decimalSeparator, encoding]);
  useEffect(() => {
    if (!file || isXlsx) return;
    let alive = true;
    previewFile(file, encoding).then((p) => {
      if (!alive) return;
      setPreviewState({ file, encoding, data: p });
      setMapping((m) => (Object.values(m).some(Boolean) ? m : guessMapping(p.headers)));
      const sample = p.rows.map((r) => r.join(" ")).join(" ");
      if (/\d,\d{1,3}(?!\d)/.test(sample) && p.delimiter !== ",") setDecimalSeparator(",");
      if (/\b\d{2}\/\d{2}\/\d{4}\b/.test(sample)) setDateFormat("dd/MM/yyyy");
    }).catch(() => setPreviewState(null));
    return () => { alive = false; };
  }, [file, encoding, isXlsx]);

  // What the last accepted import of this account used. Optional help: if the read fails, the form works as without it.
  const remembered = useQuery({
    queryKey: keys.scoped(orgId, "imports", "suggested-mapping", accountId),
    enabled: accountId !== "",
    staleTime: 0, // the previous import may have finished since this was last read
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/imports/suggested-mapping", { params: { path: { orgId }, query: { accountId } } })),
  });
  // Applied once per file and account, and only while the person has not changed a column themselves.
  const [touched, setTouched] = useState(false);
  const [applied, setApplied] = useState<{ file: File; accountId: string; reused: boolean } | null>(null);
  const settled = accountId !== "" && !remembered.isFetching;
  const readable = file && (isXlsx ? remembered.data?.format === "XLSX" : preview !== null);
  if (file && settled && readable && !touched && (applied?.file !== file || applied.accountId !== accountId)) {
    const columns = reuseMapping(remembered.data?.mapping, isXlsx ? null : preview!.headers);
    setApplied({ file, accountId, reused: columns !== null });
    if (columns) {
      const m = remembered.data!.mapping!;
      setMapping(columns);
      if (m.dateFormat && DATE_FORMATS.some(([value]) => value === m.dateFormat)) setDateFormat(m.dateFormat);
      if (m.decimalSeparator === "," || m.decimalSeparator === ".") setDecimalSeparator(m.decimalSeparator);
    } else if (preview) {
      // Nothing that fits: back to the guess, so another account's columns are never left behind.
      setMapping(guessMapping(preview.headers));
    }
  }
  const reused = Boolean(applied?.reused && applied.file === file && applied.accountId === accountId && !touched);
  const edit = (key: Field, value: string) => { setTouched(true); setMapping({ ...mapping, [key]: value }); };

  const account = accounts.data?.find((a) => a.id === accountId);
  const optionalUsed = FIELDS.filter((f) => !MAIN.has(f.key) && mapping[f.key].trim()).map((f) => f.label.toLowerCase());
  const headerOptions = useMemo(() => preview?.headers ?? [], [preview]);

  function pick(f: File | undefined | null) {
    setError(null);
    if (!f) return;
    const ext = f.name.toLowerCase().split(".").pop();
    if (ext !== "csv" && ext !== "xlsx") return setFieldErrors({ file: "Format non pris en charge : CSV ou XLSX uniquement." });
    if (f.size > MAX_BYTES) return setFieldErrors({ file: "Fichier trop volumineux (10 Mo maximum)." });
    if (f.size === 0) return setFieldErrors({ file: "Le fichier est vide." });
    setFieldErrors({});
    setMapping({ bookingDate: "", valueDate: "", amount: "", debit: "", credit: "", currency: "", description: "", reference: "", type: "" });
    setTouched(false);
    setFile(f);
  }

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!accountId) e.accountId = "Choisissez le compte concerné par ce relevé.";
    if (!file) e.file = "Choisissez un fichier.";
    if (!mapping.bookingDate.trim()) e.bookingDate = "Colonne obligatoire.";
    if (!mapping.description.trim()) e.description = "Colonne obligatoire.";
    const hasAmount = Boolean(mapping.amount.trim());
    const hasDc = Boolean(mapping.debit.trim() || mapping.credit.trim());
    if (hasAmount === hasDc) e.amount = "Indiquez soit une colonne Montant signé, soit Débit et/ou Crédit (pas les deux).";
    return e;
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const e = validate();
    setFieldErrors(e);
    if (Object.keys(e).length || !file) return focusInvalid(ev.currentTarget as HTMLElement);
    setBusy(true);
    setError(null);
    const m = Object.fromEntries(Object.entries(mapping).map(([k, v]) => [k, v.trim() || null]));
    const body = { ...m, dateFormat, decimalSeparator, encoding, delimiter: preview?.delimiter ?? null };
    const fd = new FormData();
    fd.append("file", file);
    const qs = new URLSearchParams({ accountId, mapping: JSON.stringify(body), allowPartial: String(allowPartial) });
    try {
      const res = await bffFetch(`/api/v1/organizations/${orgId}/imports?${qs}`, { method: "POST", body: fd, headers: { "Idempotency-Key": idemKey.current } });
      const job = (await res.json()) as { id: string };
      await qc.invalidateQueries({ queryKey: keys.scoped(orgId, "imports") });
      router.push(`/app/${orgId}/imports/${job.id}`);
    } catch (x) {
      setError(x);
    } finally {
      setBusy(false);
    }
  }

  const select = (f: (typeof FIELDS)[number]) => {
    const common = { label: f.label, required: f.required, hint: f.hint, error: fieldErrors[f.key] };
    return isXlsx || !preview ? (
      <TextField key={f.key} {...common} mono placeholder="Nom exact de la colonne" value={mapping[f.key]} onChange={(e) => edit(f.key, e.target.value)} />
    ) : (
      <SelectField key={f.key} {...common} value={mapping[f.key]} onChange={(e) => edit(f.key, e.target.value)}>
        <option value="">Non utilisée</option>
        {headerOptions.map((h) => <option key={h} value={h}>{h}</option>)}
      </SelectField>
    );
  };

  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Import" title="Importer un relevé"
        description="Le fichier est analysé par KORAYA après l'envoi. Les lignes déjà importées sont reconnues et ignorées." />
      <form onSubmit={submit} noValidate className="flex max-w-4xl flex-col gap-6">
          <FormError error={error} />
          <Panel className="grid gap-5 p-5 md:grid-cols-2">
            <h2 className="k-eyebrow text-link md:col-span-2">Étape 1 sur 2 · Compte et fichier</h2>
            {accounts.data?.length === 0 ? <p className="rounded-sm bg-info-soft px-3 py-2 text-sm text-info md:col-span-2">Un relevé se range dans un compte, et vous n&apos;en avez pas encore. <Link href={`/app/${orgId}/sources`} className="font-semibold underline">Ajouter un compte</Link></p> : null}
            <SelectField label="Compte" required value={accountId} error={fieldErrors.accountId} onChange={(e) => setAccountId(e.target.value)}
              hint={account ? `Devise du compte : ${account.currency}. Toutes les lignes doivent être dans cette devise.` : undefined}>
              <option value="">Choisir un compte…</option>
              {accounts.data?.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
            </SelectField>
            <SelectField label="Format des caractères" value={encoding} onChange={(e) => setEncoding(e.target.value as typeof encoding)} hint="Si les accents s'affichent mal dans l'aperçu, choisissez l'autre option.">
              <option value="UTF-8">Standard (UTF-8)</option><option value="WINDOWS-1252">Anciens logiciels bancaires (Windows-1252)</option>
            </SelectField>
            <div className="md:col-span-2">
              <label htmlFor="import-file"
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files[0]); }}
                className={cx("flex cursor-pointer flex-col items-center gap-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus rounded-md border border-dashed px-6 py-8 text-center transition-colors",
                  dragging ? "border-forest bg-forest-soft" : "border-field bg-canvas/50 hover:bg-canvas")}>
                {file ? <FileSpreadsheet aria-hidden className="size-7 text-navy" /> : <UploadCloud aria-hidden className="size-7 text-muted" />}
                <span className="text-sm font-medium text-navy">{file ? file.name : "Déposez un fichier ou cliquez pour le choisir"}</span>
                <span className="text-xs text-muted">{file ? formatFileSize(file.size) : "CSV ou XLSX · 10 Mo et 100 000 lignes maximum"}</span>
                <input id="import-file" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only"
                  aria-invalid={fieldErrors.file ? true : undefined} aria-describedby={fieldErrors.file ? "import-file-err" : undefined} onChange={(e) => pick(e.target.files?.[0])} />
              </label>
              {fieldErrors.file ? <p id="import-file-err" role="alert" className="mt-1.5 text-xs font-medium text-danger">{fieldErrors.file}</p> : null}
            </div>
          </Panel>

          {preview ? (
            <Panel className="overflow-hidden">
              <p className="border-b border-line px-4 py-3 text-sm font-semibold text-navy">Aperçu <span className="font-normal text-muted">· séparateur « {preview.delimiter === "\t" ? "tabulation" : preview.delimiter} »</span></p>
              <div className="max-h-80 overflow-auto">
                <table className="w-full text-xs">
                  <caption className="sr-only">Premières lignes du fichier</caption>
                  <thead className="bg-canvas/60"><tr>{preview.headers.map((h) => <th key={h} scope="col" className="px-3 py-2 text-left font-mono font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-line">{preview.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="px-3 py-1.5 font-mono whitespace-nowrap text-muted">{c}</td>)}</tr>)}</tbody>
                </table>
              </div>
            </Panel>
          ) : null}

          {file ? (
            <Panel className="grid gap-5 p-5 md:grid-cols-2">
              <div className="md:col-span-2"><h2 className="k-eyebrow text-link">Étape 2 sur 2 · Colonnes du fichier</h2>{reused ? (
                <p role="status" className="mt-2 rounded-md border border-line bg-canvas px-4 py-3 text-sm text-navy">Colonnes reprises du dernier import de ce compte ({formatRelative(remembered.data?.lastImportedAt)}). Vérifiez-les avant de lancer l&apos;import.</p>
              ) : preview ? <p className="mt-1 text-sm text-muted">KORAYA a proposé des colonnes d&apos;après leurs titres : vérifiez-les avec l&apos;aperçu.</p> : null}</div>
              {isXlsx ? <p className="text-sm text-muted md:col-span-2">Pour un fichier XLSX, saisissez les noms exacts des colonnes de la première ligne de la feuille (l&apos;aperçu n&apos;est disponible que pour les CSV).</p> : null}
              {FIELDS.filter((f) => MAIN.has(f.key)).map(select)}
              <SelectField label="Format des dates" value={dateFormat} onChange={(e) => setDateFormat(e.target.value)}>
                {DATE_FORMATS.map(([value, example]) => <option key={value} value={value}>{example}</option>)}
              </SelectField>
              <SelectField label="Séparateur décimal" value={decimalSeparator} onChange={(e) => setDecimalSeparator(e.target.value as "." | ",")}>
                <option value=".">Point (1234.50)</option><option value=",">Virgule (1234,50)</option>
              </SelectField>
              <Disclosure className="md:col-span-2" title="Colonnes facultatives"
                hint={optionalUsed.length > 0 ? `Utilisées : ${optionalUsed.join(", ")}.` : "Date de valeur, référence, devise, type d'opération."}>
                {FIELDS.filter((f) => !MAIN.has(f.key)).map(select)}
              </Disclosure>
              <label className="flex items-start gap-3 text-sm md:col-span-2">
                <input type="checkbox" checked={allowPartial} onChange={(e) => setAllowPartial(e.target.checked)} className="mt-0.5 size-4 accent-forest" />
                <span><span className="font-medium">Importer les lignes valides même si certaines sont rejetées</span><span className="block text-xs text-muted">Sinon, une seule ligne invalide fait rejeter tout le fichier.</span></span>
              </label>
            </Panel>
          ) : null}

        <div className="flex flex-col items-start gap-3">
          <Button type="submit" size="lg" loading={busy} className="max-sm:w-full">Lancer l&apos;import</Button>
          <p className="text-xs text-muted">L&apos;analyse se poursuit en arrière-plan ; vous serez redirigé vers le suivi de l&apos;import.</p>
        </div>
      </form>
    </>
  );
}
