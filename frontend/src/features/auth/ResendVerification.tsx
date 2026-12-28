"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/ErrorPanel";
import { api, unwrap } from "@/lib/api/client";

/** Sends a new confirmation link to a known address. Not a form, so it can sit inside one. */
export function ResendVerification({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState<unknown>(null);

  async function send() {
    setState("busy");
    setError(null);
    try {
      await unwrap(api.POST("/api/v1/auth/email/verify/resend", { body: { email } }));
      setState("sent");
    } catch (e) {
      setError(e);
      setState("idle");
    }
  }

  // Same wording whether or not the account exists: the backend does not reveal it.
  if (state === "sent") {
    return <p role="status" className="text-sm text-ink">Si un compte non confirmé existe pour cette adresse, un nouveau lien vient d&apos;être envoyé. Il est valable 24 heures. Pensez à regarder dans les courriers indésirables.</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      <FormError error={error} />
      <Button type="button" variant="secondary" loading={state === "busy"} onClick={() => void send()}>Recevoir un nouveau lien</Button>
    </div>
  );
}
