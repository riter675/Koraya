/**
 * French wording of the audit trail. The backend records stable codes (`expense.approved`); people read these
 * labels. The code stays visible in small type and in the details, because an auditor may need the exact value.
 */
export const AUDIT_GROUPS: { label: string; actions: Record<string, string> }[] = [
  { label: "Connexion et compte", actions: {
    "auth.user.registered": "Compte créé", "auth.user.registration_duplicate": "Inscription avec une adresse déjà utilisée",
    "auth.email.verified": "Adresse e-mail confirmée", "auth.email.verification_resent": "Lien de confirmation renvoyé",
    "auth.login.succeeded": "Connexion réussie", "auth.login.failed": "Échec de connexion", "auth.login.mfa_required": "Code de double authentification demandé",
    "auth.account.locked": "Compte bloqué temporairement", "auth.session.revoked": "Session fermée", "auth.session.idle_timeout": "Session fermée après inactivité",
    "auth.token.refreshed": "Session prolongée", "auth.refresh_token.reuse_detected": "Réutilisation suspecte d'une session",
    "auth.password.changed": "Mot de passe modifié", "auth.password.reset_requested": "Réinitialisation du mot de passe demandée",
    "auth.password.reset_completed": "Mot de passe réinitialisé", "auth.profile.updated": "Profil modifié",
    "auth.mfa.enrollment_started": "Activation de la double authentification commencée", "auth.mfa.enabled": "Double authentification activée",
    "auth.mfa.disabled": "Double authentification désactivée", "auth.mfa.failed": "Code de double authentification refusé",
    "auth.mfa.recovery_code_used": "Code de secours utilisé", "auth.mfa.recovery_codes_regenerated": "Codes de secours régénérés",
    "user.data_exported": "Données personnelles téléchargées", "user.account_closed": "Compte fermé", "user.account_close_denied": "Fermeture du compte refusée",
    "usage_measurement.granted": "Mesure d'utilisation acceptée", "usage_measurement.refused": "Mesure d'utilisation refusée",
    "notification.preference.updated": "Choix de rappels modifié",
    "push.device.registered": "Téléphone enregistré pour les notifications", "push.device.unregistered": "Téléphone retiré des notifications",
  } },
  { label: "Organisation et membres", actions: {
    "organization.created": "Organisation créée", "organization.updated": "Informations de l'organisation modifiées",
    "organization.security_policy.updated": "Règle de sécurité modifiée", "organization.invitation.created": "Invitation envoyée",
    "organization.invitation.revoked": "Invitation annulée", "organization.member.joined": "Membre arrivé", "organization.member.left": "Membre parti",
    "organization.member.revoked": "Accès d'un membre retiré", "organization.member.role_changed": "Rôle d'un membre modifié",
    "first_steps.dismissed": "Premiers pas masqués", "insight.rated": "Avis donné sur un bilan",
  } },
  { label: "Sources, imports et transactions", actions: {
    "financial_source.created": "Source déclarée", "financial_source.renamed": "Source renommée", "financial_source.archived": "Source archivée",
    "financial_source.restored": "Source restaurée", "financial_account.created": "Compte ajouté", "financial_account.updated": "Compte modifié",
    "financial_account.archived": "Compte archivé", "financial_account.restored": "Compte restauré",
    "import.created": "Import lancé", "import.completed": "Import terminé", "import.failed": "Import en échec", "import.retried": "Import relancé",
    "transaction.annotated": "Transaction annotée", "transaction.commented": "Transaction commentée", "transaction.exported": "Transactions exportées",
    "category.created": "Catégorie créée", "category.updated": "Catégorie modifiée", "category.archived": "Catégorie archivée", "category.restored": "Catégorie restaurée",
  } },
  { label: "Espace personnel", actions: {
    "personal_space.created": "Espace personnel ouvert", "personal_space.erased": "Espace personnel effacé",
    "transaction.recorded": "Opération déclarée", "transaction.edited": "Opération déclarée modifiée", "transaction.excluded": "Opération exclue des totaux",
    "transaction.included": "Opération réintégrée", "transaction.corrected": "Opération importée corrigée",
    "transfer.created": "Virement entre comptes enregistré", "transfer.linked": "Opérations liées en virement", "transfer.unlinked": "Virement délié",
    "transaction.cancelled": "Opération annulée", "transfer.cancelled": "Virement annulé",
    "balance.declared": "Solde déclaré", "balance.withdrawn": "Déclaration de solde retirée",
  } },
  { label: "Rapprochement", actions: {
    "reconciliation.run.completed": "Rapprochement automatique effectué", "reconciliation.match.proposed": "Correspondance proposée",
    "reconciliation.match.confirmed": "Correspondance confirmée", "reconciliation.match.approved": "Correspondance validée",
    "reconciliation.match.rejected": "Correspondance refusée", "reconciliation.match.reversed": "Correspondance annulée",
    "reconciliation.exception.resolved": "Exception traitée",
    "month_review.completed": "Mois revu", "month_review.reopened": "Revue du mois rouverte",
  } },
  { label: "Dépenses et budgets", actions: {
    "expense.created": "Dépense créée", "expense.updated": "Dépense modifiée", "expense.submitted": "Dépense soumise",
    "expense.approved": "Dépense approuvée", "expense.rejected": "Dépense refusée", "expense.cancelled": "Dépense annulée",
    "expense.payment_recorded": "Paiement enregistré", "expense.self_decision_denied": "Décision sur sa propre dépense refusée",
    "expense.receipt.added": "Justificatif ajouté", "expense.receipt.removed": "Justificatif retiré",
    "supplier.created": "Fournisseur ajouté", "supplier.updated": "Fournisseur modifié", "supplier.archived": "Fournisseur archivé",
    "budget.created": "Budget créé", "budget.updated": "Budget modifié", "budget.archived": "Budget archivé",
  } },
  { label: "Rapports, intégrations et système", actions: {
    "report.exported": "Rapport exporté", "audit.events.searched": "Journal d'audit consulté",
    "api_key.created": "Clé d'API créée", "api_key.revoked": "Clé d'API révoquée",
    "webhook.created": "Webhook créé", "webhook.updated": "Webhook modifié", "webhook.deleted": "Webhook supprimé",
    "webhook.pinged": "Webhook testé", "webhook.redelivered": "Envoi de webhook relancé", "webhook.secret_rotated": "Secret de webhook renouvelé",
    "webhook.auto_disabled": "Webhook désactivé après des échecs répétés", "support.request.created": "Demande d'aide envoyée",
    "retention.purge.completed": "Purge des données expirées",
  } },
];

const ACTIONS: Record<string, string> = Object.assign({}, ...AUDIT_GROUPS.map((g) => g.actions));

export const OBJECT_TYPES: Record<string, string> = {
  api_key: "Clé d'API", audit_event: "Journal d'audit", balance_declaration: "Déclaration de solde", budget: "Budget", category: "Catégorie", expense: "Dépense",
  financial_account: "Compte", financial_source: "Source", import_job: "Import", insight: "Bilan", invitation: "Invitation", member: "Membre", month_review: "Revue du mois",
  organization: "Organisation", reconciliation_exception: "Exception de rapprochement", reconciliation_match: "Correspondance",
  reconciliation_run: "Rapprochement", report: "Rapport", retention: "Conservation des données", session: "Session",
  supplier: "Fournisseur", support_request: "Demande d'aide", transaction: "Transaction", transfer: "Virement entre comptes", user: "Utilisateur",
  webhook: "Webhook", webhook_delivery: "Envoi de webhook",
};

/** Label of an audit action; an unknown code (newer backend) stays readable instead of disappearing. */
export const auditActionLabel = (code?: string | null) => (code ? ACTIONS[code] ?? code : "Action inconnue");
export const objectTypeLabel = (code?: string | null) => (code ? OBJECT_TYPES[code] ?? code : "");
