"use client";
import { useQuery } from "@tanstack/react-query";
import { Bell, BriefcaseBusiness, ChartNoAxesColumn, ChevronRight, FileDown, KeyRound, MonitorSmartphone, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { BottomSheet } from "@/components/personal/BottomSheet";
import { Segmented } from "@/components/personal/Segmented";
import { ErrorBanner, Skeleton } from "@/components/personal/States";
import { PersonalReminders, PersonalUsageChoice } from "@/features/guidance/personal";
import { USAGE } from "@/features/guidance/wording";
import { useSession } from "@/features/session/useSession";
import { downloadFile, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { personalApi } from "../api";
import { CloseAccountForm, MfaPanel, PasswordForm, SessionsPanel } from "../parts/Security";
import { initials, maskEmail } from "../profile";
import { PERSONAL_THEMES, applyPersonalTheme, type PersonalTheme } from "../theme";

const THEME_LABELS: Record<PersonalTheme, string> = { light: "Clair", dark: "Sombre", auto: "Auto" };
/** Light, dark, then the device's choice, as in the P2 profile. */
const THEME_ORDER: readonly PersonalTheme[] = ["light", "dark", "auto"];

type Sheet = "mfa" | "sessions" | "password" | "close" | "reminders" | "usage" | null;

/**
 * Profil (P3.6): who is signed in, the way to KORAYA Entreprise, security, preferences and the person's data.
 * Only existing endpoints (/auth/*, /me/*); the profile shows no money and computes nothing.
 */
export function Profile({ theme }: { theme: PersonalTheme }) {
  const session = useSession();
  const user = session.data?.user;
  const [sheet, setSheet] = useState<Sheet>(null);
  const sessions = useQuery({ queryKey: keys.me("sessions"), queryFn: () => unwrap(personalApi.GET("/api/v1/auth/sessions")) });
  const close = () => setSheet(null);

  return (
    <div className="ps-stack ps-profile" data-gap="24">
      <h1 className="ps-title">Profil</h1>

      {session.isPending ? <Skeleton shape="identity" /> : user ? (
        <div className="ps-identity">
          <span className="ps-avatar" aria-hidden>{initials(user.firstName, user.lastName, user.email)}</span>
          <span className="ps-stack" data-gap="4">
            <span className="ps-heading">{[user.firstName, user.lastName].filter(Boolean).join(" ") || "Vous"}</span>
            <span className="ps-support">{maskEmail(user.email)} · espace personnel</span>
          </span>
        </div>
      ) : null}

      <Link href="/app" className="ps-card ps-business">
        <BriefcaseBusiness aria-hidden size={24} className="ps-business-icon" />
        <span className="ps-grow ps-stack" data-gap="4">
          <span className="ps-heading">Vous gérez une activité ?</span>
          <span className="ps-support">KORAYA Entreprise, séparé de cet espace : rien de vos comptes personnels n&apos;y est visible.</span>
        </span>
        <ChevronRight aria-hidden size={20} />
      </Link>

      <Group title="Sécurité">
        <PrefRow icon={<ShieldCheck aria-hidden size={20} />} label="Double authentification"
          value={user ? (user.mfaEnabled ? "activée" : "désactivée") : ""} onOpen={() => setSheet("mfa")} />
        <PrefRow icon={<MonitorSmartphone aria-hidden size={20} />} label="Sessions et appareils"
          value={sessions.data ? String(sessions.data.length) : ""} onOpen={() => setSheet("sessions")} />
        <PrefRow icon={<KeyRound aria-hidden size={20} />} label="Mot de passe" onOpen={() => setSheet("password")} />
      </Group>

      <ThemeChoice initial={theme} />

      <Group title="Rappels et mesure">
        <PrefRow icon={<Bell aria-hidden size={20} />} label="Rappels" onOpen={() => setSheet("reminders")} />
        <PrefRow icon={<ChartNoAxesColumn aria-hidden size={20} />} label={USAGE.title} onOpen={() => setSheet("usage")} />
      </Group>

      <Group title="Vos données" note="Fermer votre compte efface définitivement votre espace personnel. Vos entreprises KORAYA restent, sans vous.">
        <ExportRow />
        <PrefRow icon={<Trash2 aria-hidden size={20} />} label="Fermer mon compte" danger onOpen={() => setSheet("close")} />
      </Group>

      <BottomSheet open={sheet === "reminders"} onClose={close} title="Rappels" detent="large">
        <PersonalReminders />
      </BottomSheet>
      <BottomSheet open={sheet === "usage"} onClose={close} title={USAGE.title} detent="large">
        <PersonalUsageChoice />
      </BottomSheet>
      <BottomSheet open={sheet === "mfa"} onClose={close} title="Double authentification" detent="large">
        <MfaPanel enabled={Boolean(user?.mfaEnabled)} />
      </BottomSheet>
      <BottomSheet open={sheet === "sessions"} onClose={close} title="Sessions et appareils" detent="large">
        <SessionsPanel query={sessions} />
      </BottomSheet>
      <BottomSheet open={sheet === "password"} onClose={close} title="Changer le mot de passe" detent="large">
        <PasswordForm onDone={close} />
      </BottomSheet>
      <BottomSheet open={sheet === "close"} onClose={close} title="Fermer votre compte" detent="large">
        <CloseAccountForm mfaEnabled={Boolean(user?.mfaEnabled)} onCancel={close} />
      </BottomSheet>
    </div>
  );
}

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const id = `ps-group-${title.normalize("NFD").replace(/[^a-z]/gi, "").toLowerCase()}`;
  return (
    <section className="ps-stack" data-gap="8" aria-labelledby={id}>
      <h2 id={id} className="ps-label">{title}</h2>
      <ul className="ps-card ps-prefs">{children}</ul>
      {note ? <p className="ps-caption ps-muted">{note}</p> : null}
    </section>
  );
}

function PrefRow({ icon, label, value, danger, onOpen }: { icon: ReactNode; label: string; value?: string; danger?: boolean; onOpen: () => void }) {
  return (
    <li>
      <button type="button" className="ps-pref" data-tone={danger ? "danger" : undefined} aria-haspopup="dialog" onClick={onOpen}>
        {icon}
        <span className="ps-grow">{label}</span>
        {value ? <span className="ps-muted">{value}</span> : null}
        <ChevronRight aria-hidden size={18} className="ps-muted" />
      </button>
    </li>
  );
}

/** The whole export is the backend's (GET /me/data-export, personal space included); the page only saves the file. */
function ExportRow() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = async () => {
    setBusy(true); setError(null);
    try { await downloadFile("/api/v1/me/data-export", "koraya-donnees-personnelles.json"); } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return (
    <li>
      <button type="button" className="ps-pref" disabled={busy} onClick={() => void run()}>
        <FileDown aria-hidden size={20} />
        <span className="ps-grow">{busy ? "Préparation de l'export…" : "Exporter mes données"}</span>
        <span className="ps-muted">JSON</span>
      </button>
      {error ? <div className="ps-pref-error"><ErrorBanner error={error} onRetry={() => void run()} /></div> : null}
    </li>
  );
}

/**
 * Theme, per device. The page reads the cookie on the server and passes it, so the server and the browser render the
 * same choice (no hydration mismatch). Moved here from the P3.0 profile.
 */
function ThemeChoice({ initial }: { initial: PersonalTheme }) {
  const [theme, setTheme] = useState<PersonalTheme>(initial);
  const choose = (t: PersonalTheme) => { setTheme(t); applyPersonalTheme(t, document.querySelector<HTMLElement>("[data-space='personal']")); };
  return (
    <section className="ps-stack" data-gap="8" aria-labelledby="ps-group-prefs">
      <h2 id="ps-group-prefs" className="ps-label">Préférences</h2>
      <div className="ps-card ps-stack" data-gap="12">
        <p id="ps-theme-label" className="ps-body">Thème</p>
        <Segmented labelledBy="ps-theme-label" value={theme} onChange={choose} options={THEME_ORDER.filter((t) => PERSONAL_THEMES.includes(t)).map((t) => ({ value: t, label: THEME_LABELS[t] }))} />
        <p className="ps-caption ps-muted">{theme === "auto" ? "Suit le réglage de votre appareil." : "Gardé sur cet appareil."}</p>
      </div>
    </section>
  );
}

