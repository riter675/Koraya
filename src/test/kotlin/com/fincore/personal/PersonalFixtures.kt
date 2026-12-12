package com.fincore.personal

import com.fincore.support.Api
import com.fincore.support.OrgFixture
import com.fincore.support.Resp
import com.fincore.support.Session
import java.time.LocalDate
import java.util.UUID

/** A person's personal space with a cash account, a mobile money account and a bank account (synthetic data only). */
data class PersonalFixture(val owner: Session, val spaceId: UUID, val cash: UUID, val momo: UUID, val bank: UUID) {
    val path get() = "/api/v1/organizations/$spaceId"
    /** For the shared import helper, which expects an organization fixture. */
    fun asOrg() = OrgFixture(owner, spaceId, bank, cash)
}

fun Api.openPersonalSpace(s: Session): UUID {
    val r = post("/api/v1/me/personal-space", null, s.accessToken)
    check(r.status in setOf(200, 201)) { r.raw }
    return UUID.fromString(r.text("id"))
}

fun Api.personalAccount(s: Session, space: UUID, type: String, name: String, currency: String = "XOF"): UUID {
    val src = post("/api/v1/organizations/$space/sources", mapOf("name" to "$name source", "type" to type), s.accessToken)
    check(src.status == 201) { src.raw }
    val acc = post("/api/v1/organizations/$space/accounts", mapOf("sourceId" to src.text("id"), "name" to name, "currency" to currency), s.accessToken)
    check(acc.status == 201) { acc.raw }
    return UUID.fromString(acc.text("id"))
}

fun Api.personal(owner: Session = signUp(), bankCurrency: String = "XOF"): PersonalFixture {
    val space = openPersonalSpace(owner)
    return PersonalFixture(
        owner, space,
        personalAccount(owner, space, "CASH", "Espèces"),
        personalAccount(owner, space, "MOBILE_MONEY", "Portefeuille mobile"),
        personalAccount(owner, space, "BANK", "Compte bancaire", bankCurrency),
    )
}

fun Api.declare(
    p: PersonalFixture, account: UUID, amountMinor: Long, description: String = "Opération test",
    date: LocalDate = LocalDate.now().minusDays(1), headers: Map<String, String> = emptyMap(), token: String = p.owner.accessToken,
): Resp = post("${p.path}/transactions/declared",
    mapOf("accountId" to account, "bookingDate" to date.toString(), "amountMinor" to amountMinor, "description" to description), token, headers)

fun Resp.id(): UUID = UUID.fromString(text("id"))
fun Resp.version(): Long = json("version").asLong()
fun ifMatch(version: Long) = mapOf("If-Match" to "\"$version\"")
