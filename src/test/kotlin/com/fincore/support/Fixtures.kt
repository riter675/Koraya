package com.fincore.support

import java.util.UUID

data class OrgFixture(val owner: Session, val orgId: UUID, val bankAccountId: UUID, val booksAccountId: UUID)

/** Builds an organization with one BANK account and one INTERNAL_BOOKS account in [currency]. */
fun Api.orgWithAccounts(currency: String = "XOF"): OrgFixture {
    val owner = signUp()
    val org = createOrg(owner)
    val bank = post("/api/v1/organizations/$org/sources", mapOf("name" to "Banque Test", "type" to "BANK"), owner.accessToken)
    check(bank.status == 201) { bank.raw }
    val books = post("/api/v1/organizations/$org/sources", mapOf("name" to "Comptabilite", "type" to "INTERNAL_BOOKS"), owner.accessToken)
    val bankAcc = post("/api/v1/organizations/$org/accounts",
        mapOf("sourceId" to bank.text("id"), "name" to "Compte courant", "currency" to currency, "identifier" to "TG0550010203040506070809"), owner.accessToken)
    check(bankAcc.status == 201) { bankAcc.raw }
    val booksAcc = post("/api/v1/organizations/$org/accounts",
        mapOf("sourceId" to books.text("id"), "name" to "Grand livre banque", "currency" to currency), owner.accessToken)
    return OrgFixture(owner, org, UUID.fromString(bankAcc.text("id")), UUID.fromString(booksAcc.text("id")))
}

/** French-style bank export mapping: dd/MM/yyyy, ';' delimiter, ',' decimals. */
const val FR_MAPPING = """{"bookingDate":"Date","amount":"Montant","description":"Libelle","reference":"Reference","dateFormat":"dd/MM/yyyy","decimalSeparator":",","delimiter":";"}"""

fun Api.importCsv(
    fx: OrgFixture, accountId: UUID, csv: String, mapping: String = FR_MAPPING, allowPartial: Boolean = false,
    token: String = fx.owner.accessToken, idempotencyKey: String? = null, fileName: String = "releve.csv",
): Resp = upload(
    "/api/v1/organizations/${fx.orgId}/imports", fileName, csv.toByteArray(Charsets.UTF_8),
    mapOf("accountId" to accountId.toString(), "mapping" to mapping, "allowPartial" to allowPartial.toString()), token,
    if (idempotencyKey != null) mapOf("Idempotency-Key" to idempotencyKey) else emptyMap(),
)
