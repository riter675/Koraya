"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Download, Eye, EyeOff, Laptop, Pencil, ShieldCheck, ShieldOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { useState, type FormEvent } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorPanel, FormError } from "@/components/ui/ErrorPanel";
import { PasswordField, TextField } from "@/components/ui/Field";
import { RecoveryCodes } from "@/components/ui/RecoveryCodes";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { ReminderPreferences, UsageChoice } from "@/features/guidance/business";
import { USAGE } from "@/features/guidance/wording";
import { useSession } from "@/features/session/useSession";
import { PASSWORD_MIN } from "@/features/auth/authCalls";
import { api, downloadFile, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { isApiError } from "@/lib/errors/api-error";
import { errorMessage } from "@/lib/errors/messages";
import { formatDateTime, formatRelative } from "@/lib/formatting/dates";
import { describeDevice } from "@/lib/formatting/device";
import type { ThemeId } from "@/lib/theme";
import { focusInvalid } from "@/lib/focusInvalid";
import { ThemePicker } from "./ThemePicker";

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 grid gap-6 border-t border-line py-8 first-of-type:border-t-0 first-of-type:pt-0 md:grid-cols-[16rem_1fr]">
      <div>
        <h2 className="k-section text-navy">{title}</h2>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

const SECTIONS = [
  ["profil", "Profil"], ["sessions", "Sessions"], ["mot-de-passe", "Mot de passe"], ["double-authentification", "Double authentification"],
  ["donnees", "Vos données"], ["apparence", "Apparence"], ["fermer-le-compte", "Fermer le compte"],
] as const;

/** The file can take a few seconds to prepare: the button says so, and a failure is told instead of lost. */
function DataExport() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  async function run() {
    setBusy(true); setErr(null);
    try { await downloadFile("/api/v1/me/data-export", "koraya-donnees-personnelles.json"); } catch (e) { setErr(e); } finally { setBusy(false); }
  }
  return (
    <div className="flex flex-col items-start gap-3">
      <FormError error={err} />
      <Button variant="secondary" loading={busy} onClick={() => void run()}><Download aria-hidden className="size-4" />Télécharger mes données</Button>
    </div>
  );
}

export function AccountPage({ theme }: { theme: ThemeId }) {
  const session = useSession();
  const user = session.data?.user;
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Compte personnel" title="Mon compte" description="Votre identité, vos sessions et la sécurité de votre accès. Ces réglages vous concernent, pas l'organisation." />
      <nav aria-label="Sections du compte" className="mb-8 flex flex-wrap gap-x-5 border-b border-line pb-2 text-sm">
        {SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`} className="inline-flex min-h-11 items-center font-medium text-link underline-offset-4 hover:underline lg:min-h-9">{label}</a>)}
      </nav>
      <Section id="profil" title="Profil" description="Votre nom et votre téléphone. L'adresse e-mail sert d'identifiant et ne se modifie pas ici.">
        {user ? <Profile user={user} /> : <TableSkeleton rows={2} cols={2} />}
      </Section>
      <Section id="sessions" title="Sessions actives" description="Appareils actuellement connectés à votre compte."><Sessions /></Section>
      <Section id="mot-de-passe" title="Mot de passe" description="Changer le mot de passe ferme vos autres sessions."><PasswordChange /></Section>
      <Section id="double-authentification" title="Double authentification" description="Un code à usage unique (application TOTP) est demandé à chaque connexion.">
        <Mfa enabled={Boolean(user?.mfaEnabled)} />
      </Section>
      <Section id="rappels" title="Rappels" description="Ce que KORAYA vous rappelle, dans l'application ou par e-mail."><ReminderPreferences /></Section>
      <Section id="mesure" title={USAGE.title} description="Votre choix, modifiable à tout moment."><UsageChoice /></Section>
      <Section id="donnees" title="Vos données" description="Export de toutes les données personnelles détenues à votre sujet (JSON).">
        <DataExport />
      </Section>
      <Section id="apparence" title="Apparence" description="Choisissez le thème de votre espace. L'aperçu montre les vraies couleurs de chaque thème.">
        <ThemePicker initial={theme} />
      </Section>
      <Section id="fermer-le-compte" title="Fermer le compte" description="Irréversible : vos accès sont supprimés et votre identité est anonymisée. Les écritures d'audit des organisations sont conservées.">
        <CloseAccount mfaEnabled={Boolean(user?.mfaEnabled)} />
      </Section>
    </>
  );
}

type User = NonNullable<ReturnType<typeof useSession>["data"]>["user"] & object;

/** Normalizes what people type ("+228 90 12 34 56", "90-12-34-56") to the stored form (digits, optional leading +). */
export function normalizePhone(raw: string): string {
  return raw.trim().replace(/[\s.\-()]/g, "");
}

function Profile({ user }: { user: User }) {
  const qc = useQueryClient();
  const notify = useToast();
  const [editing, setEditing] = useState(false);
  const [firstName, setFirstName] = useState(user.firstName ?? "");
  const [lastName, setLastName] = useState(user.lastName ?? "");
  const [phone, setPhone] = useState(user.phone ?? "");
  const [fieldErr, setFieldErr] = useState<{ firstName?: string; lastName?: string; phone?: string }>({});
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  function start() {
    setFirstName(user.firstName ?? ""); setLastName(user.lastName ?? ""); setPhone(user.phone ?? "");
    setFieldErr({}); setErr(null); setEditing(true);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const f = firstName.trim(), l = lastName.trim(), ph = normalizePhone(phone);
    const fe: typeof fieldErr = {};
    if (!f) fe.firstName = "Prénom requis";
    if (!l) fe.lastName = "Nom requis";
    if (ph && !/^\+?[0-9]{8,15}$/.test(ph)) fe.phone = "8 à 15 chiffres, indicatif « + » facultatif (ex. +22890123456)";
    setFieldErr(fe); setErr(null);
    if (Object.keys(fe).length) return;
    setBusy(true);
    try {
      await unwrap(api.PUT("/api/v1/me", { body: { firstName: f, lastName: l, phone: ph || null } }));
      await qc.invalidateQueries({ queryKey: keys.session() });
      setEditing(false);
      notify({ kind: "success", text: "Profil mis à jour." });
    } catch (x) {
      if (isApiError(x) && x.code === "INVALID_PHONE") setFieldErr({ phone: "Numéro de téléphone invalide." });
      else setErr(x);
    } finally { setBusy(false); }
  }

  if (!editing) {
    return (
      <div className="flex flex-col gap-4">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div><dt className="text-muted">Nom</dt><dd className="font-medium">{user.firstName} {user.lastName}</dd></div>
          <div><dt className="text-muted">Adresse e-mail</dt><dd className="font-medium">{user.email} {user.emailVerified ? <Badge tone="success">Confirmée</Badge> : <Badge tone="warning">Non confirmée</Badge>}</dd></div>
          <div><dt className="text-muted">Téléphone</dt><dd>{user.phone ?? "Non renseigné"}</dd></div>
          <div><dt className="text-muted">Compte créé le</dt><dd className="tabular">{formatDateTime(user.createdAt)}</dd></div>
        </dl>
        <div><Button variant="secondary" size="sm" onClick={start}><Pencil aria-hidden className="size-4" />Modifier le profil</Button></div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="grid max-w-md gap-4" aria-label="Modifier le profil">
      <FormError error={err} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Prénom" required autoComplete="given-name" maxLength={100} value={firstName} onChange={(e) => setFirstName(e.target.value)} error={fieldErr.firstName} autoFocus />
        <TextField label="Nom" required autoComplete="family-name" maxLength={100} value={lastName} onChange={(e) => setLastName(e.target.value)} error={fieldErr.lastName} />
      </div>
      <TextField label="Téléphone" type="tel" autoComplete="tel" inputMode="tel" maxLength={24} value={phone} onChange={(e) => setPhone(e.target.value)}
        error={fieldErr.phone} hint="Facultatif. Laissez vide pour le retirer." />
      <div className="flex gap-2">
        <Button type="submit" loading={busy}>Enregistrer</Button>
        <Button variant="ghost" onClick={() => setEditing(false)} disabled={busy}>Annuler</Button>
      </div>
    </form>
  );
}

function Sessions() {
  const qc = useQueryClient();
  const notify = useToast();
  const q = useQuery({ queryKey: keys.me("sessions"), queryFn: () => unwrap(api.GET("/api/v1/auth/sessions")) });
  const revoke = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/api/v1/auth/sessions/{id}", { params: { path: { id } } })),
    onSuccess: () => { notify({ kind: "success", text: "Session fermée." }); void qc.invalidateQueries({ queryKey: keys.me("sessions") }); },
    onError: (e) => notify({ kind: "error", text: errorMessage(e), traceId: isApiError(e) ? e.traceId : undefined }),
  });
  if (q.isPending) return <TableSkeleton rows={2} cols={3} />;
  if (q.isError) return <ErrorPanel error={q.error} onRetry={() => void q.refetch()} />;
  return (
    <ul className="flex flex-col divide-y divide-line k-panel">
      {q.data.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
          <Laptop aria-hidden className="size-5 text-muted" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium" title={s.userAgent ?? undefined}>{describeDevice(s.userAgent)}</p>
            <p className="text-xs text-muted">Adresse IP {s.ipAddress ?? "inconnue"} · active {formatRelative(s.lastSeenAt)} · ouverte le {formatDateTime(s.createdAt)}</p>
          </div>
          {s.current ? <Badge tone="info">Cette session</Badge> : (
            <Button size="sm" variant="secondary" loading={revoke.isPending && revoke.variables === s.id} onClick={() => revoke.mutate(s.id!)}>Fermer</Button>
          )}
        </li>
      ))}
    </ul>
  );
}

function PasswordChange() {
  const notify = useToast();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [fieldErr, setFieldErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (next.length < PASSWORD_MIN) { setFieldErr(`${PASSWORD_MIN} caractères minimum`); return focusInvalid(e.currentTarget as HTMLElement); }
    setFieldErr(undefined); setErr(null); setBusy(true);
    try {
      await unwrap(api.POST("/api/v1/auth/password/change", { body: { currentPassword: cur, newPassword: next } }));
      setCur(""); setNext("");
      notify({ kind: "success", text: "Mot de passe modifié. Vos autres sessions ont été fermées." });
    } catch (e2) {
      if (isApiError(e2) && e2.code === "WEAK_PASSWORD") setFieldErr("Mot de passe trop faible ou trop courant.");
      else setErr(e2);
    } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} noValidate className="grid max-w-md gap-4">
      <FormError error={err} />
      <PasswordField label="Mot de passe actuel" autoComplete="current-password" required value={cur} onChange={(e) => setCur(e.target.value)} />
      <PasswordField label="Nouveau mot de passe" hint={`${PASSWORD_MIN} caractères minimum. Une phrase de passe est idéale.`} autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} error={fieldErr} />
      <div><Button type="submit" loading={busy}>Changer le mot de passe</Button></div>
    </form>
  );
}

function Mfa({ enabled }: { enabled: boolean }) {
  const qc = useQueryClient();
  const notify = useToast();
  const [enrollment, setEnrollment] = useState<{ secret?: string; otpauthUri?: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [regenOpen, setRegenOpen] = useState(false);

  const refreshSession = () => qc.invalidateQueries({ queryKey: keys.session() });
  async function run(fn: () => Promise<void>) {
    setErr(null); setBusy(true);
    try { await fn(); } catch (e) { setErr(e); } finally { setBusy(false); }
  }

  if (codes) return <div className="flex flex-col gap-4"><RecoveryCodes codes={codes} /><div><Button onClick={() => setCodes(null)}>J&apos;ai conservé mes codes</Button></div></div>;

  if (enabled) {
    return (
      <div className="flex flex-col gap-4">
        <p className="flex items-center gap-2 text-sm"><ShieldCheck aria-hidden className="size-5 text-success" />Double authentification active.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setRegenOpen(true)}>Régénérer les codes de récupération</Button>
          <Button variant="danger" onClick={() => setDisableOpen(true)}><ShieldOff aria-hidden className="size-4" />Désactiver</Button>
        </div>
        <CodeDialog open={regenOpen} onClose={() => setRegenOpen(false)} title="Nouveaux codes de récupération" description="Les anciens codes cesseront de fonctionner." confirm="Générer"
          onSubmit={async ({ code: c }) => { const r = await unwrap(api.POST("/api/v1/auth/mfa/recovery-codes", { body: { code: c } })); setRegenOpen(false); setCodes(r.recoveryCodes ?? []); }} />
        <CodeDialog open={disableOpen} onClose={() => setDisableOpen(false)} title="Désactiver la double authentification" description="Votre compte sera protégé par le seul mot de passe." confirm="Désactiver" withPassword danger
          onSubmit={async ({ code: c, password }) => { await unwrap(api.POST("/api/v1/auth/mfa/totp/disable", { body: { code: c, password: password ?? "" } })); setDisableOpen(false); notify({ kind: "success", text: "Double authentification désactivée." }); await refreshSession(); }} />
      </div>
    );
  }

  if (!enrollment) {
    return (
      <div className="flex flex-col gap-3">
        <FormError error={err} />
        <div><Button loading={busy} onClick={() => run(async () => { setEnrollment(await unwrap(api.POST("/api/v1/auth/mfa/totp/enroll"))); })}>Activer la double authentification</Button></div>
      </div>
    );
  }

  return (
    <form className="flex max-w-lg flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void run(async () => {
      const r = await unwrap(api.POST("/api/v1/auth/mfa/totp/activate", { body: { code: code.replace(/\s/g, "") } }));
      setEnrollment(null); setCode(""); setCodes(r.recoveryCodes ?? []); await refreshSession();
    }); }}>
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
        <li>Ouvrez votre application d&apos;authentification (Google Authenticator, Microsoft Authenticator, Aegis…) et scannez le QR code.</li>
        <li>Saisissez le code à 6 chiffres qu&apos;elle affiche.</li>
      </ol>
      <TotpSecret secret={enrollment.secret} otpauthUri={enrollment.otpauthUri} />
      <FormError error={err} />
      <TextField label="Code de vérification" inputMode="numeric" autoComplete="one-time-code" mono required maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} />
      <div className="flex gap-2"><Button type="submit" loading={busy}>Confirmer l&apos;activation</Button><Button variant="ghost" onClick={() => setEnrollment(null)}>Annuler</Button></div>
    </form>
  );
}

/**
 * The QR code is drawn in the page (SVG), never fetched from a third-party image service: the otpauth URI carries the
 * secret. The key itself stays masked until the person asks to see it, for manual entry or when the camera fails.
 */
function TotpSecret({ secret, otpauthUri }: { secret?: string; otpauthUri?: string }) {
  const notify = useToast();
  const [revealed, setRevealed] = useState(false);
  const grouped = secret?.replace(/(.{4})/g, "$1 ").trim() ?? "";
  async function copy() {
    if (!secret) return;
    try { await navigator.clipboard.writeText(secret); notify({ kind: "success", text: "Clé copiée. Effacez-la de votre presse-papiers après usage." }); }
    catch { notify({ kind: "error", text: "Copie impossible : affichez la clé et recopiez-la." }); }
  }
  return (
    <div className="flex flex-col gap-4 k-panel p-4 sm:flex-row sm:items-start">
      {otpauthUri ? (
        <div className="shrink-0 self-center rounded-sm bg-white p-2 ring-1 ring-line">
          <QRCodeSVG value={otpauthUri} size={176} level="M" marginSize={2} fgColor="#0b1720" bgColor="#FFFFFF"
            title="QR code d'activation de la double authentification" />
        </div>
      ) : null}
      <div className="flex min-w-0 flex-col gap-2 text-sm">
        <p className="font-medium text-navy">Pas de caméra ?</p>
        <p className="text-muted">Ajoutez le compte à la main avec cette clé, type « basé sur le temps ».</p>
        <p className="font-mono text-base tracking-wider break-all text-navy" aria-live="polite">
          {revealed ? grouped : "•••• •••• •••• ••••"}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setRevealed((r) => !r)} aria-pressed={revealed}>
            {revealed ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}{revealed ? "Masquer la clé" : "Afficher la clé"}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void copy()}><Copy aria-hidden className="size-4" />Copier la clé</Button>
        </div>
      </div>
    </div>
  );
}

function CodeDialog({ open, onClose, title, description, confirm, withPassword, danger, onSubmit }: {
  open: boolean; onClose: () => void; title: string; description?: string; confirm: string; withPassword?: boolean; danger?: boolean;
  onSubmit: (v: { code: string; password?: string }) => Promise<void>;
}) {
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const formId = `f-${title.length}`;
  return (
    <Dialog open={open} onClose={() => { setErr(null); onClose(); }} title={title} description={description}
      footer={<><Button variant="ghost" onClick={onClose}>Annuler</Button><Button type="submit" form={formId} variant={danger ? "danger" : "primary"} loading={busy}>{confirm}</Button></>}>
      <form id={formId} className="flex flex-col gap-4" onSubmit={async (e) => {
        e.preventDefault(); setErr(null); setBusy(true);
        try { await onSubmit({ code: code.replace(/\s/g, ""), password }); setCode(""); setPassword(""); } catch (x) { setErr(x); } finally { setBusy(false); }
      }}>
        <FormError error={err} />
        {withPassword ? <TextField label="Mot de passe" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /> : null}
        <TextField label="Code de l'application" inputMode="numeric" autoComplete="one-time-code" mono required value={code} onChange={(e) => setCode(e.target.value)} />
      </form>
    </Dialog>
  );
}

/** Must match the server (PrivacyController.CONFIRMATION). */
const CLOSE_PHRASE = "FERMER MON COMPTE";

function CloseAccount({ mfaEnabled }: { mfaEnabled: boolean }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [phrase, setPhrase] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      await unwrap(api.POST("/api/v1/me/close", { body: { password, code: code.replace(/\s/g, "") || null, confirmation: phrase.trim().toUpperCase() } }));
      qc.clear();
      router.replace("/?account=closed");
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>Fermer mon compte</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Fermer définitivement votre compte"
        description="Si vous êtes le seul propriétaire d'une organisation, transférez d'abord la propriété."
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Annuler</Button><Button type="submit" form="close-account" variant="danger" loading={busy} disabled={phrase.trim().toUpperCase() !== CLOSE_PHRASE}>Fermer le compte</Button></>}>
        <form id="close-account" onSubmit={submit} className="flex flex-col gap-4">
          <FormError error={err} />
          <TextField label="Mot de passe" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          {mfaEnabled ? <TextField label="Code de double authentification" inputMode="numeric" autoComplete="one-time-code" mono required value={code} onChange={(e) => setCode(e.target.value)} /> : null}
          <TextField label={`Recopiez « ${CLOSE_PHRASE} »`} mono required autoComplete="off" value={phrase} onChange={(e) => setPhrase(e.target.value)} />
        </form>
      </Dialog>
    </>
  );
}
