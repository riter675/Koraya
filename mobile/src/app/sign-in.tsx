import { zodResolver } from "@hookform/resolvers/zod";
import { useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { z } from "zod";
import { api, unwrap } from "@/api/client";
import { biometricAvailable } from "@/auth/biometric";
import { session } from "@/auth/session";
import { ApiError, isApiError } from "@/lib/errors/api-error";
import { registerForPush } from "@/notifications/push";
import { Button, ErrorNotice, Field, Signature, Text, type InputRef, WebLink } from "@/ui/components";
import { colors, fonts, space } from "@/ui/theme";

// Same rules and messages as the web form (frontend/src/features/auth/LoginForm.tsx).
const schema = z.object({
  email: z.string().trim().min(1, "Saisissez votre adresse e-mail").email("Adresse e-mail invalide").max(254),
  password: z.string().min(1, "Saisissez votre mot de passe").max(128),
});
type Values = z.infer<typeof schema>;

export default function SignIn() {
  const insets = useSafeAreaInsets();
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const passwordRef = useRef<InputRef>(null);
  const { control, handleSubmit, formState: { errors, isSubmitting } } = useForm<Values>({
    resolver: zodResolver(schema), defaultValues: { email: "", password: "" },
  });

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try {
      const r = await unwrap(api.POST("/api/v1/auth/login", { body: { email: v.email.trim(), password: v.password } }));
      if (r.status === "MFA_REQUIRED" && r.mfaToken) return setMfaToken(r.mfaToken);
      await completeSignIn(r);
    } catch (e) {
      setError(e);
    }
  });

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: colors.ivory }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ backgroundColor: colors.navy, paddingTop: insets.top + space.xl, paddingHorizontal: space.xl, paddingBottom: space.xxl, gap: space.lg }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Image source={require("../../assets/splash-icon.png")} style={{ width: 34, height: 34 }} accessibilityIgnoresInvertColors />
            <Text style={{ fontFamily: fonts.bold, fontSize: 18, letterSpacing: 4, color: colors.ivory }} accessibilityRole="header">KORAYA</Text>
          </View>
          <Text style={{ fontFamily: fonts.display, fontSize: 30, lineHeight: 36, color: colors.ivory }}>
            Votre finance.{"\n"}<Text style={{ fontFamily: fonts.displayItalic, fontSize: 30, lineHeight: 36, color: colors.gold }}>Vos ambitions.</Text>
          </Text>
        </View>

        <View style={{ padding: space.xl, gap: space.lg, paddingBottom: insets.bottom + space.xl }}>
          {mfaToken ? (
            <MfaStep mfaToken={mfaToken} onRestart={() => setMfaToken(null)} />
          ) : (
            <>
              <View style={{ gap: space.sm }}>
                <Text variant="eyebrow">Espace client</Text>
                <Text variant="title" accessibilityRole="header">Connexion</Text>
                <Text variant="caption" style={{ fontSize: 15 }}>Accédez à l’espace financier de votre organisation.</Text>
              </View>
              <Signature />
              {error ? <ErrorNotice error={error} /> : null}
              <Controller control={control} name="email" render={({ field }) => (
                <Field label="Adresse e-mail" required value={field.value} onChangeText={field.onChange} onBlur={field.onBlur}
                  error={errors.email?.message} placeholder="nom@entreprise.com" autoCapitalize="none" autoCorrect={false}
                  keyboardType="email-address" autoComplete="email" textContentType="username" returnKeyType="next"
                  onSubmitEditing={() => passwordRef.current?.focus()} submitBehavior="submit" />
              )} />
              <Controller control={control} name="password" render={({ field }) => (
                <Field label="Mot de passe" required secret inputRef={passwordRef} value={field.value} onChangeText={field.onChange}
                  onBlur={field.onBlur} error={errors.password?.message} autoComplete="current-password" textContentType="password"
                  returnKeyType="go" onSubmitEditing={() => onSubmit()} />
              )} />
              <Button title="Se connecter" onPress={() => onSubmit()} loading={isSubmitting} />
              <View style={{ gap: 4 }}>
                <WebLink path="/forgot-password" title="Mot de passe oublié" />
                <WebLink path="/register" title="Créer un compte" />
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function MfaStep({ mfaToken, onRestart }: { mfaToken: string; onRestart: () => void }) {
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState("");
  const [fieldError, setFieldError] = useState<string>();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function verify() {
    const v = code.replace(/\s+/g, "");
    setFieldError(undefined);
    if (!recovery && !/^\d{6}$/.test(v)) return setFieldError("Le code comporte 6 chiffres.");
    if (recovery && v.length < 8) return setFieldError("Saisissez un code de récupération complet.");
    setBusy(true);
    setError(null);
    try {
      const r = await unwrap(api.POST("/api/v1/auth/mfa/verify", { body: recovery ? { mfaToken, recoveryCode: v } : { mfaToken, code: v } }));
      await completeSignIn(r);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  const expired = isApiError(error) && (error.status === 401 || error.code === "MFA_CHALLENGE_EXPIRED");
  return (
    <>
      <View style={{ gap: space.sm }}>
        <Text variant="eyebrow">Double authentification</Text>
        <Text variant="title" accessibilityRole="header">Vérification</Text>
        <Text variant="caption" style={{ fontSize: 15 }}>
          {recovery ? "Saisissez l'un de vos codes de récupération. Chaque code ne sert qu'une fois."
            : "Saisissez le code à 6 chiffres affiché par votre application d'authentification."}
        </Text>
      </View>
      <Signature />
      {error ? <ErrorNotice error={error} message={expired ? "La vérification a expiré. Reconnectez-vous." : undefined} /> : null}
      {expired ? <Button title="Recommencer la connexion" kind="secondary" onPress={onRestart} /> : (
        <>
          <Field key={recovery ? "rc" : "totp"} label={recovery ? "Code de récupération" : "Code de vérification"} required
            value={code} onChangeText={setCode} error={fieldError} autoFocus autoCapitalize="none" autoCorrect={false}
            keyboardType={recovery ? "default" : "number-pad"} textContentType="oneTimeCode" autoComplete="one-time-code"
            maxLength={recovery ? 32 : 7} onSubmitEditing={verify} style={{ fontFamily: fonts.semibold, letterSpacing: 4, fontSize: 20 }} />
          <Button title="Vérifier" onPress={verify} loading={busy} />
          <Pressable onPress={() => { setRecovery((r) => !r); setCode(""); setFieldError(undefined); }} accessibilityRole="button" style={{ minHeight: 48, justifyContent: "center" }}>
            <Text style={{ fontFamily: fonts.semibold, color: colors.forest, textAlign: "center" }}>
              {recovery ? "Utiliser un code de l'application" : "Utiliser un code de récupération"}
            </Text>
          </Pressable>
        </>
      )}
    </>
  );
}

/** Stores the session, then offers biometric unlock and notifications (both optional). */
async function completeSignIn(tokens: { accessToken?: string | null; refreshToken?: string | null; expiresIn?: number | null }) {
  if (!tokens.accessToken) throw new ApiError(500, { detail: "Incomplete token response" });
  await session.signIn(tokens);
  if (await biometricAvailable()) {
    Alert.alert("Déverrouillage biométrique", "Protéger l'accès à KORAYA par votre empreinte ou Face ID sur cet appareil ?", [
      { text: "Plus tard", style: "cancel" },
      { text: "Activer", onPress: () => session.setBiometricUnlock(true) },
    ]);
  }
  registerForPush();
}
