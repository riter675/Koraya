"use client";
import { useCopy } from "@/lib/useCopy";
import { useMutation, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { useId, useState, type FormEvent } from "react";
import { usePersonalToast } from "@/components/personal/PersonalToast";
import { ErrorBanner, Skeleton } from "@/components/personal/States";
import { PASSWORD_MIN } from "@/features/auth/authCalls";
import { unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { formatDateTime, formatRelative } from "@/lib/formatting/dates";
import { describeDevice } from "@/lib/formatting/device";
import { personalApi } from "../api";
import { SEND_NOW } from "../data";
import { CLOSE_PHRASE, closePhraseMatches, normalizeCode } from "../profile";
import { Field } from "./AddSheet";

/*
 * Security of the profile (P3.6), on the endpoints KORAYA Entreprise's account page already uses (/auth/*, /me/*):
 * the same account, the same rules (password policy, second factor, closure). Nothing here is Personnel-specific
 * except the look; the backend decides every refusal.
 */

type SessionView = Schemas["SessionView"];

/** Runs one call, keeps its error for the banner, and says when it is busy. */
function useCall() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return { busy, error, run, clear: () => setError(null) };
}

export function SessionsPanel({ query }: { query: UseQueryResult<SessionView[]> }) {
  const qc = useQueryClient();
  const notify = usePersonalToast();
  const revoke = useMutation({
    ...SEND_NOW,
    mutationFn: (id: string) => unwrap(personalApi.DELETE("/api/v1/auth/sessions/{id}", { params: { path: { id } } })),
    onSuccess: () => notify({ text: "Session fermée : cet appareil devra se reconnecter." }),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.me("sessions") }),
  });
  if (query.isPending) return <Skeleton shape="block" />;
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;
  return (
    <div className="ps-stack" data-gap="12">
      <p className="ps-support">Les appareils connectés à votre compte KORAYA, espace personnel et entreprises compris.</p>
      {revoke.isError ? <ErrorBanner error={revoke.error} /> : null}
      <ul className="ps-card ps-rows">
        {query.data.map((s) => (
          <li key={s.id} className="ps-row ps-session">
            <span className="ps-stack" data-gap="4">
              <span className="ps-body">{describeDevice(s.userAgent)}</span>
              <span className="ps-caption ps-muted">Active {formatRelative(s.lastSeenAt)} · ouverte le {formatDateTime(s.createdAt)}</span>
            </span>
            {s.current ? <span className="ps-badge">Cet appareil</span> : (
              <button type="button" className="ps-button" data-variant="quiet" data-size="small" disabled={revoke.isPending}
                aria-label={`Fermer la session ${describeDevice(s.userAgent)}`} onClick={() => revoke.mutate(s.id!)}>
                {revoke.isPending && revoke.variables === s.id ? "Fermeture…" : "Fermer"}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PasswordForm({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const notify = usePersonalToast();
  const ids = { current: useId(), next: useId() };
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const call = useCall();
  const short = next.length > 0 && next.length < PASSWORD_MIN;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!current || next.length < PASSWORD_MIN) return;
    void call.run(async () => {
      await unwrap(personalApi.POST("/api/v1/auth/password/change", { body: { currentPassword: current, newPassword: next } }));
      void qc.invalidateQueries({ queryKey: keys.me("sessions") });
      notify({ text: "Mot de passe changé. Vos autres sessions ont été fermées." });
      onDone();
    });
  };
  return (
    <form className="ps-stack" data-gap="16" onSubmit={submit} noValidate>
      <p className="ps-support">Changer le mot de passe ferme vos autres sessions, sur tous vos appareils.</p>
      <Field id={ids.current} label="Mot de passe actuel">
        <input id={ids.current} type="password" className="ps-input" autoComplete="current-password" required value={current}
          onChange={(e) => { setCurrent(e.target.value); call.clear(); }} />
      </Field>
      <Field id={ids.next} label="Nouveau mot de passe">
        <input id={ids.next} type="password" className="ps-input" autoComplete="new-password" required value={next} aria-invalid={short || undefined}
          aria-describedby={`${ids.next}-hint`} onChange={(e) => { setNext(e.target.value); call.clear(); }} />
        <p id={`${ids.next}-hint`} className="ps-caption ps-muted">{PASSWORD_MIN} caractères au moins ; un mot de passe courant est refusé.</p>
      </Field>
      {call.error ? <ErrorBanner error={call.error} /> : null}
      <div className="ps-actions">
        <button aria-busy={call.busy} type="submit" className="ps-button" disabled={call.busy || !current || next.length < PASSWORD_MIN}>
          {call.busy ? "Enregistrement…" : "Changer le mot de passe"}
        </button>
      </div>
    </form>
  );
}

type MfaStep = { kind: "idle" } | { kind: "enrolling"; secret?: string; otpauthUri?: string } | { kind: "codes"; codes: string[] } | { kind: "regenerate" } | { kind: "disable" };

/** Second factor (TOTP): enrol, confirm with a first code, keep the recovery codes; regenerate them; switch it off. */
export function MfaPanel({ enabled }: { enabled: boolean }) {
  const qc = useQueryClient();
  const notify = usePersonalToast();
  const { state: copyState, copy } = useCopy();
  const [step, setStep] = useState<MfaStep>({ kind: "idle" });
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const ids = { code: useId(), password: useId() };
  const call = useCall();
  const refreshSession = () => qc.invalidateQueries({ queryKey: keys.session() });
  const go = (s: MfaStep) => { setStep(s); setCode(""); setPassword(""); call.clear(); };

  if (step.kind === "codes") {
    return (
      <div className="ps-stack" data-gap="16">
        <p className="ps-banner" data-tone="info" role="status">Gardez ces codes hors ligne : ils ne seront plus affichés. Chacun ouvre une connexion si vous perdez votre téléphone.</p>
        <ul className="ps-card ps-codes">{step.codes.map((c) => <li key={c}>{c}</li>)}</ul>
        <div className="ps-actions">
          <button type="button" className="ps-button" onClick={() => go({ kind: "idle" })}>J&apos;ai gardé mes codes</button>
          <button type="button" className="ps-button" data-variant="quiet" onClick={() => void copy(step.codes.join("\n"))}>{copyState === "copied" ? "Codes copiés" : "Copier les codes"}</button>
        </div>
        <p className="ps-support" role="status">{copyState === "failed" ? "Copie impossible : recopiez les codes à la main." : ""}</p>
      </div>
    );
  }

  const codeField = (
    <Field id={ids.code} label="Code de l'application">
      <input id={ids.code} className="ps-input" inputMode="numeric" autoComplete="one-time-code" maxLength={12} required value={code}
        onChange={(e) => { setCode(e.target.value); call.clear(); }} />
    </Field>
  );

  if (step.kind === "enrolling") {
    const submit = (e: FormEvent) => {
      e.preventDefault();
      void call.run(async () => {
        const r = await unwrap(personalApi.POST("/api/v1/auth/mfa/totp/activate", { body: { code: normalizeCode(code) } }));
        await refreshSession();
        go({ kind: "codes", codes: r.recoveryCodes ?? [] });
      });
    };
    return (
      <form className="ps-stack" data-gap="16" onSubmit={submit} noValidate>
        <ol className="ps-howto">
          <li>Ouvrez votre application d&apos;authentification et scannez ce code.</li>
          <li>Saisissez le code à 6 chiffres qu&apos;elle affiche.</li>
        </ol>
        {/* Drawn in the page: the otpauth URI carries the secret and is never sent to an image service. */}
        {step.otpauthUri ? (
          <div className="ps-qr"><QRCodeSVG value={step.otpauthUri} size={176} level="M" marginSize={2} fgColor="#0B1720" bgColor="#FFFFFF" title="Code QR d'activation" /></div>
        ) : null}
        <TotpKey secret={step.secret} />
        {codeField}
        {call.error ? <ErrorBanner error={call.error} /> : null}
        <div className="ps-actions">
          <button aria-busy={call.busy} type="submit" className="ps-button" disabled={call.busy || !code.trim()}>{call.busy ? "Vérification…" : "Activer"}</button>
          <button type="button" className="ps-button" data-variant="quiet" onClick={() => go({ kind: "idle" })}>Annuler</button>
        </div>
      </form>
    );
  }

  if (step.kind === "regenerate" || step.kind === "disable") {
    const disabling = step.kind === "disable";
    const submit = (e: FormEvent) => {
      e.preventDefault();
      void call.run(async () => {
        if (disabling) {
          await unwrap(personalApi.POST("/api/v1/auth/mfa/totp/disable", { body: { code: normalizeCode(code), password } }));
          await refreshSession();
          notify({ text: "Double authentification désactivée." });
          go({ kind: "idle" });
        } else {
          const r = await unwrap(personalApi.POST("/api/v1/auth/mfa/recovery-codes", { body: { code: normalizeCode(code) } }));
          go({ kind: "codes", codes: r.recoveryCodes ?? [] });
        }
      });
    };
    return (
      <form className="ps-stack" data-gap="16" onSubmit={submit} noValidate>
        <p className="ps-support">{disabling ? "Votre compte ne sera plus protégé que par le mot de passe." : "Les anciens codes de récupération cesseront de fonctionner."}</p>
        {disabling ? (
          <Field id={ids.password} label="Mot de passe">
            <input id={ids.password} type="password" className="ps-input" autoComplete="current-password" required value={password}
              onChange={(e) => { setPassword(e.target.value); call.clear(); }} />
          </Field>
        ) : null}
        {codeField}
        {call.error ? <ErrorBanner error={call.error} /> : null}
        <div className="ps-actions">
          <button aria-busy={call.busy} type="submit" className="ps-button" data-tone={disabling ? "danger" : undefined} disabled={call.busy || !code.trim() || (disabling && !password)}>
            {call.busy ? "Envoi…" : disabling ? "Désactiver" : "Générer de nouveaux codes"}
          </button>
          <button type="button" className="ps-button" data-variant="quiet" onClick={() => go({ kind: "idle" })}>Annuler</button>
        </div>
      </form>
    );
  }

  return (
    <div className="ps-stack" data-gap="16">
      <p className="ps-support">
        {enabled
          ? "Activée : un code de votre application est demandé à chaque connexion, en plus du mot de passe."
          : "Désactivée. Avec elle, un mot de passe volé ne suffit plus : un code de votre téléphone est demandé à chaque connexion."}
      </p>
      {call.error ? <ErrorBanner error={call.error} /> : null}
      <div className="ps-actions">
        {enabled ? (
          <>
            <button type="button" className="ps-button" onClick={() => go({ kind: "regenerate" })}>Nouveaux codes de récupération</button>
            <button type="button" className="ps-button" data-variant="quiet" onClick={() => go({ kind: "disable" })}>Désactiver</button>
          </>
        ) : (
          <button aria-busy={call.busy} type="button" className="ps-button" disabled={call.busy} onClick={() => void call.run(async () => {
            const r = await unwrap(personalApi.POST("/api/v1/auth/mfa/totp/enroll"));
            setStep({ kind: "enrolling", secret: r.secret, otpauthUri: r.otpauthUri });
          })}>{call.busy ? "Préparation…" : "Activer la double authentification"}</button>
        )}
      </div>
    </div>
  );
}

/** The key for manual entry stays masked until asked for: it is the secret itself. */
function TotpKey({ secret }: { secret?: string }) {
  const [shown, setShown] = useState(false);
  if (!secret) return null;
  return (
    <div className="ps-stack" data-gap="8">
      <p className="ps-caption ps-muted">Pas de caméra ? Ajoutez le compte à la main avec cette clé (type « basé sur le temps »).</p>
      <p className="ps-totp-key" aria-live="polite">{shown ? secret.replace(/(.{4})/g, "$1 ").trim() : "•••• •••• •••• ••••"}</p>
      <div className="ps-actions">
        <button type="button" className="ps-button" data-variant="quiet" data-size="small" aria-pressed={shown} onClick={() => setShown((v) => !v)}>
          {shown ? "Masquer la clé" : "Afficher la clé"}
        </button>
      </div>
    </div>
  );
}

/**
 * Closure is the backend's (POST /me/close): password, second factor when enabled, and the typed phrase. It erases
 * the personal space in the same transaction (ADR-0024) and refuses while the person is the last owner of a business.
 */
export function CloseAccountForm({ mfaEnabled, onCancel }: { mfaEnabled: boolean; onCancel: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const ids = { password: useId(), code: useId(), phrase: useId() };
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [phrase, setPhrase] = useState("");
  const call = useCall();
  const ready = Boolean(password) && (!mfaEnabled || Boolean(code.trim())) && closePhraseMatches(phrase);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    void call.run(async () => {
      await unwrap(personalApi.POST("/api/v1/me/close", { body: { password, code: normalizeCode(code) || null, confirmation: phrase.trim().toUpperCase() } }));
      qc.clear();
      router.replace("/?account=closed");
    });
  };
  const edit = (set: (v: string) => void) => (e: { target: { value: string } }) => { set(e.target.value); call.clear(); };
  return (
    <form className="ps-stack" data-gap="16" onSubmit={submit} noValidate>
      <div className="ps-banner" data-tone="danger">
        <div className="ps-grow ps-stack" data-gap="8">
          <p className="ps-body">C&apos;est définitif.</p>
          <p className="ps-support">Votre espace personnel est effacé : comptes, opérations, déclarations et imports. Votre identité est anonymisée et vos sessions sont fermées. Vos entreprises KORAYA restent, sans vous ; si vous en êtes le seul propriétaire, transférez-la d&apos;abord.</p>
          <p className="ps-support">Pour garder une copie, exportez d&apos;abord vos données.</p>
        </div>
      </div>
      <Field id={ids.password} label="Mot de passe">
        <input id={ids.password} type="password" className="ps-input" autoComplete="current-password" required value={password} onChange={edit(setPassword)} />
      </Field>
      {mfaEnabled ? (
        <Field id={ids.code} label="Code de double authentification">
          <input id={ids.code} className="ps-input" inputMode="numeric" autoComplete="one-time-code" maxLength={12} required value={code} onChange={edit(setCode)} />
        </Field>
      ) : null}
      <Field id={ids.phrase} label={`Recopiez « ${CLOSE_PHRASE} »`}>
        <input id={ids.phrase} className="ps-input" autoComplete="off" autoCapitalize="characters" spellCheck={false} required value={phrase} onChange={edit(setPhrase)} />
      </Field>
      {call.error ? <ErrorBanner error={call.error} /> : null}
      <div className="ps-actions">
        <button aria-busy={call.busy} type="submit" className="ps-button" data-tone="danger" disabled={call.busy || !ready}>{call.busy ? "Fermeture…" : "Fermer définitivement mon compte"}</button>
        <button type="button" className="ps-button" data-variant="quiet" onClick={onCancel}>Annuler</button>
      </div>
    </form>
  );
}
