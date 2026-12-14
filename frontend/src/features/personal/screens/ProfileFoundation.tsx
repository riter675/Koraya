"use client";
import { useState } from "react";
import { PERSONAL_THEMES, applyPersonalTheme, parsePersonalTheme, type PersonalTheme } from "../theme";

const LABELS: Record<PersonalTheme, string> = { auto: "Comme l'appareil", light: "Ivoire (clair)", dark: "Nuit (sombre)" };

/** P3.0: the theme choice (auto / clair / sombre). The rest of the profile is lot P3.6. */
export function ProfileFoundation() {
  const [theme, setTheme] = useState<PersonalTheme>(() =>
    typeof document === "undefined" ? "auto" : parsePersonalTheme(document.querySelector<HTMLElement>("[data-space='personal']")?.dataset.personalTheme));
  return (
    <div className="ps-stack" data-gap="20">
      <h1 className="ps-title">Profil</h1>
      <fieldset className="ps-card ps-fieldset">
        <legend className="ps-label">Apparence</legend>
        {PERSONAL_THEMES.map((t) => (
          <label key={t} className="ps-choice">
            <input
              type="radio" name="ps-theme" value={t} checked={theme === t}
              onChange={() => { setTheme(t); applyPersonalTheme(t, document.querySelector<HTMLElement>("[data-space='personal']")); }}
            />
            <span className="ps-body">{LABELS[t]}</span>
          </label>
        ))}
      </fieldset>
      <p className="ps-support">Le reste du profil (exporter, fermer le compte, sécurité) arrive avec le lot P3.6.</p>
    </div>
  );
}
