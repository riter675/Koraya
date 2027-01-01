import { ApiError, isApiError } from "./api-error";

/**
 * French, user-facing messages keyed by the backend's stable error codes (docs/api/errors.md).
 * Unknown codes fall back to a status-based message; the traceId is always offered for support.
 */
const MESSAGES: Record<string, string> = {
  // 400 / 401 / 403 (docs/api/error-catalog.md)
  MALFORMED_REQUEST: "Requête invalide.",
  UNAUTHORIZED: "Votre session a expiré. Reconnectez-vous.",
  SESSION_EXPIRED: "Votre session a expiré. Reconnectez-vous.",
  INVALID_CREDENTIALS: "Identifiants incorrects, ou compte temporairement verrouillé après plusieurs échecs.",
  INVALID_REFRESH_TOKEN: "Votre session a expiré. Reconnectez-vous.",
  FORBIDDEN: "Votre rôle ne permet pas cette action.",
  MFA_REQUIRED_BY_ORGANIZATION: "Cette organisation exige la double authentification. Activez-la dans Mon compte.",
  MFA_REQUIRED_TO_ENFORCE: "Activez d'abord la double authentification sur votre propre compte.",
  EMAIL_NOT_VERIFIED: "Confirmez d'abord votre adresse e-mail (lien reçu par e-mail).",
  ROLE_ESCALATION: "Vous ne pouvez pas attribuer ou gérer un rôle supérieur au vôtre.",
  SELF_ROLE_CHANGE: "Vous ne pouvez pas modifier votre propre rôle.",
  INVITATION_EMAIL_MISMATCH: "Cette invitation est adressée à une autre adresse e-mail.",
  USER_SESSION_REQUIRED: "Cette action exige une session utilisateur.",
  SCOPE_EXCEEDS_ROLE: "Une clé d'API ne peut pas recevoir une permission que votre rôle n'a pas.",
  FOUR_EYES_REQUIRED: "Contrôle à quatre yeux : une autre personne doit valider cette action.",
  NOT_FOUND: "Élément introuvable ou inaccessible.",
  // 409
  CONFLICT: "L'opération entre en conflit avec l'état actuel.",
  CONCURRENT_MODIFICATION: "Quelqu'un a modifié cet élément entre-temps. Rechargez puis recommencez.",
  INTEGRITY_CONFLICT: "L'opération entre en conflit avec des données existantes.",
  ALREADY_MEMBER: "Cette personne est déjà membre de l'organisation.",
  DUPLICATE_NAME: "Ce nom est déjà utilisé dans l'organisation.",
  // Revue du mois (ADR-0026)
  MONTH_REVIEW_OPEN_ITEMS: "Il reste des points ouverts : confirmez pour terminer la revue quand même.",
  MONTH_ALREADY_REVIEWED: "Ce mois a déjà été revu, peut-être par une autre personne.",
  INVALID_MONTH: "Choisissez un mois terminé, dans les cinq dernières années.",
  // Espace personnel (ADR-0024, ADR-0025)
  NOT_AVAILABLE_FOR_SPACE_KIND: "Cette fonction n'existe pas dans ce type d'espace.",
  PERSONAL_SPACE_NOT_FOUND: "Vous n'avez pas encore d'espace personnel.",
  PERSONAL_SPACE_UNAVAILABLE: "Votre espace personnel est en cours de création. Réessayez dans un instant.",
  IMPORTED_IS_IMMUTABLE: "Une opération importée ne se modifie pas : corrigez-la par une opération déclarée.",
  EDIT_INSTEAD: "Une opération déclarée se modifie directement, sans correction.",
  EXCLUDED: "Cette opération est exclue des totaux : réintégrez-la d'abord.",
  ALREADY_EXCLUDED: "Cette opération est déjà exclue des totaux.",
  NOT_EXCLUDED: "Cette opération n'est pas exclue des totaux.",
  HAS_ACTIVE_CORRECTION: "Une correction remplace déjà cette opération : excluez d'abord la correction.",
  CORRECTED_ROW_INCLUDED: "L'opération corrigée compte de nouveau : excluez-la avant de réintégrer sa correction.",
  TRANSFER_LEG: "Cette opération fait partie d'un virement entre vos comptes : déliez d'abord le virement.",
  TRANSFER_LEG_DIRECTION: "Une opération de virement garde son sens (débit ou crédit) : déliez d'abord le virement.",
  TRANSFER_DIRECTION: "Un virement va d'un débit vers un crédit.",
  SAME_ACCOUNT: "Un virement relie deux comptes différents.",
  SAME_TRANSACTION: "Un virement relie deux opérations différentes.",
  RECEIVED_AMOUNT_REQUIRED: "Entre deux devises, indiquez le montant reçu : aucun taux n'est inventé.",
  TRANSFER_AMOUNT_MISMATCH: "Dans une même devise, le montant reçu ne peut pas dépasser le montant envoyé.",
  CANCELLED: "Cette opération est annulée : elle ne peut plus être modifiée.",
  ALREADY_CANCELLED: "C'est déjà fait : cet élément a été annulé ou remplacé entre-temps.",
  IMPORTED_NOT_CANCELLABLE: "Une opération importée ne s'annule pas : excluez-la des totaux ou corrigez-la.",
  IMPORTED_LEG: "Ce virement contient une opération importée : déliez-le plutôt que de l'annuler.",
  CATEGORY_KIND_MISMATCH: "Cette catégorie ne correspond pas au sens de l'opération (une dépense dans une catégorie de revenus, ou l'inverse).",
  ALREADY_LINKED: "Cette opération fait déjà partie d'un virement.",
  ALREADY_WITHDRAWN: "Cette déclaration de solde est déjà retirée.",
  PERIOD_TOO_LONG: "La période est limitée à 5 ans.",
  DUPLICATE_FILE: "Ce fichier a déjà été importé (ou est en cours d'import) pour ce compte.",
  IMPORT_NOT_RETRYABLE: "Seul un import en échec peut être relancé.",
  IMPORT_FILE_PURGED: "Le fichier d'origine a été supprimé (durée de conservation dépassée) : importez-le à nouveau.",
  IDEMPOTENCY_REQUEST_IN_PROGRESS: "Cette opération est déjà en cours de traitement.",
  MFA_ALREADY_ENABLED: "L'authentification à deux facteurs est déjà active.",
  MFA_NOT_PENDING: "Aucune activation de double authentification en attente.",
  ALREADY_RECONCILED: "Cette transaction est déjà rapprochée.",
  MATCH_ALREADY_PROPOSED: "Ce rapprochement est déjà proposé.",
  INVALID_MATCH_STATE: "Cette action n'est pas possible dans l'état actuel du rapprochement.",
  INVALID_EXCEPTION_STATE: "Cette exception n'est plus ouverte.",
  INVALID_EXPENSE_STATE: "Cette action n'est pas possible dans l'état actuel de la dépense.",
  DUPLICATE_SUPPLIER: "Un fournisseur actif porte déjà ce nom ou cet identifiant fiscal.",
  DUPLICATE_RECEIPT: "Ce justificatif est déjà joint à la dépense.",
  TOO_MANY_RECEIPTS: "Une dépense peut avoir au plus 5 justificatifs.",
  INVALID_PUSH_TOKEN: "Cet appareil ne peut pas recevoir de notifications.",
  SUPPLIER_ARCHIVED: "Ce fournisseur est archivé.",
  BUDGET_OVERLAP: "Un budget actif couvre déjà cette catégorie, cette devise et cette période.",
  BUDGET_BELOW_USAGE:
    "Des dépenses utilisent déjà plus que ce montant. Confirmez explicitement la réduction pour continuer.",
  ARCHIVED: "Cet élément est archivé : restaurez-le avant de le modifier.",
  SOURCE_HAS_ACCOUNTS: "Archivez d'abord les comptes actifs de cette source.",
  SOURCE_ARCHIVED: "La source de ce compte est archivée : restaurez-la d'abord.",
  ACCOUNT_BUSY: "Un import est en cours sur ce compte. Réessayez quand il sera terminé.",
  CATEGORY_IN_USE:
    "Des dépenses en cours ou des budgets actifs utilisent cette catégorie. Traitez-les avant de continuer.",
  INVALID_DELIVERY_STATE: "Seule une livraison abandonnée peut être relancée.",
  TRANSACTION_ALREADY_LINKED: "Cette transaction justifie déjà le paiement d'une autre dépense.",
  // 422
  VALIDATION_ERROR: "Certains champs sont invalides.",
  WEAK_PASSWORD: "Mot de passe trop faible (12 caractères minimum, pas un mot de passe courant).",
  INVALID_EMAIL: "Adresse e-mail invalide.",
  INVALID_PHONE: "Numéro de téléphone invalide.",
  INVALID_TOKEN: "Ce lien n'est plus valide ou a déjà été utilisé.",
  INVALID_MFA_CODE: "Code de vérification incorrect.",
  MFA_CODE_REQUIRED: "Saisissez votre code d'authentification à deux facteurs.",
  CONFIRMATION_REQUIRED: "Saisissez exactement la phrase de confirmation.",
  INVALID_IF_MATCH: "Version invalide : rechargez l'élément.",
  INVALID_IDEMPOTENCY_KEY: "Requête invalide.",
  IDEMPOTENCY_KEY_REUSED: "Cette opération a déjà été envoyée avec d'autres données.",
  INVALID_CURRENCY: "Devise non prise en charge.",
  INVALID_AMOUNT: "Montant invalide.",
  INVALID_AMOUNT_PRECISION: "Trop de décimales pour cette devise.",
  INVALID_PERIOD: "Période invalide.",
  PERIOD_TOO_LARGE: "Période trop longue.",
  INVALID_MAPPING: "Correspondance des colonnes incomplète ou incohérente.",
  EMPTY_FILE: "Le fichier est vide.",
  AUTH_BUSY: "Beaucoup de connexions en cours : réessayez dans quelques secondes.",
  CORRUPTED_FILE: "Le fichier XLSX est illisible : enregistrez-le à nouveau ou exportez-le en CSV.",
  MALFORMED_CSV: "La structure du fichier CSV est invalide (guillemets ou séparateurs incohérents).",
  TOO_MANY_ROWS: "Le fichier contient trop de lignes : découpez-le en plusieurs imports.",
  INVALID_ENCODING: "Encodage du fichier invalide : essayez WINDOWS-1252 pour les anciens exports bancaires.",
  MISSING_COLUMNS: "Colonnes introuvables dans le fichier : vérifiez la correspondance des colonnes.",
  INVALID_ROWS: "Des lignes sont invalides et les lignes partielles ne sont pas acceptées.",
  INVALID_HEADER: "La ligne d'en-tête est invalide (colonne vide ou en double).",
  FILE_TOO_LARGE: "Fichier trop volumineux (10 Mo maximum).",
  FILE_TYPE_MISMATCH: "Le contenu du fichier ne correspond pas à son extension.",
  UNSUPPORTED_FORMAT: "Format non pris en charge : utilisez un fichier CSV ou XLSX.",
  FILE_INFECTED: "Fichier refusé par l'analyse antivirus.",
  SCAN_UNAVAILABLE: "Analyse antivirus indisponible : rien n'a été enregistré, réessayez plus tard.",
  REASON_REQUIRED: "Indiquez un motif.",
  CURRENCY_MISMATCH: "Les devises ne correspondent pas.",
  INVALID_MATCH_SIDE: "Les transactions ne proviennent pas des comptes attendus.",
  LAST_OWNER: "Il faut au moins un propriétaire actif : transférez d'abord la propriété.",
  INVALID_SUPPLIER: "Fournisseur introuvable dans cette organisation.",
  INVALID_CATEGORY: "Catégorie introuvable ou inadaptée.",
  INVALID_TRANSACTION: "Transaction introuvable dans cette organisation.",
  INVALID_DATE: "Date invalide.",
  BUDGET_EXCEEDED: "Cette approbation dépasserait le budget.",
  PAYMENT_AMOUNT_MISMATCH: "La transaction liée doit être un débit du montant exact de la dépense.",
  INVALID_SCOPE: "Permission inconnue ou interdite pour une clé d'API.",
  TOO_MANY_API_KEYS: "Limite atteinte : 25 clés actives par organisation.",
  TOO_MANY_WEBHOOKS: "Limite atteinte : 10 points de terminaison par organisation.",
  INVALID_WEBHOOK_URL: "URL refusée : HTTPS public requis, sans identifiants ni fragment.",
  INVALID_EVENT_TYPE: "Type d'événement inconnu.",
  WEBHOOK_DISABLED: "Ce point de terminaison est désactivé.",
  EXPORT_TOO_LARGE: "Export trop volumineux : réduisez la période ou ajoutez des filtres.",
  AGGREGATE_OVERFLOW: "Total hors limites : réduisez la période.",
  RATE_LIMITED: "Trop de tentatives. Patientez avant de réessayer.",
  INTERNAL_ERROR: "Une erreur inattendue s'est produite.",
  // Produced by the BFF or the network layer
  CSRF_REJECTED: "Requête refusée par mesure de sécurité. Rechargez la page.",
  MFA_CHALLENGE_EXPIRED: "La vérification a expiré. Reconnectez-vous.",
  PAYLOAD_TOO_LARGE: "Fichier trop volumineux (10 Mo maximum).",
  BACKEND_UNAVAILABLE: "Le service est momentanément indisponible.",
  ROUTE_NOT_PROXIED: "Ressource introuvable.",
  UNEXPECTED_RESPONSE: "Réponse inattendue du serveur.",
  NETWORK_ERROR: "Connexion impossible. Vérifiez votre réseau.",
};

export function errorMessage(error: unknown): string {
  if (!isApiError(error)) return "Une erreur inattendue s'est produite.";
  if (error.code === "RATE_LIMITED" && error.retryAfterSeconds) {
    return `Trop de tentatives. Réessayez dans ${error.retryAfterSeconds} s.`;
  }
  return MESSAGES[error.code] ?? byStatus(error);
}

function byStatus(e: ApiError): string {
  // The backend `detail` is English and meant for developers: never shown. Every known code has its own message above.
  if (e.status === 400 || e.status === 422) return "Requête invalide : vérifiez les champs saisis.";
  if (e.status === 403) return MESSAGES.FORBIDDEN!;
  if (e.status === 404) return MESSAGES.NOT_FOUND!;
  if (e.status === 409) return MESSAGES.CONFLICT!;
  if (e.status >= 500) return MESSAGES.INTERNAL_ERROR!;
  return "La requête a échoué.";
}

export const hasKnownMessage = (code: string) => code in MESSAGES;
