package com.fincore.audit.api

import com.fincore.audit.application.AuditEventView
import com.fincore.audit.application.AuditFilter
import com.fincore.audit.application.AuditQueryService
import com.fincore.shared.paging.PageRequest
import com.fincore.shared.paging.PageResponse
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.util.UUID

@RestController
@RequestMapping("/api/v1/organizations/{orgId}/audit/events")
@Tag(name = "Audit")
class AuditController(private val query: AuditQueryService) {
    @GetMapping
    fun search(
        @PathVariable orgId: UUID,
        @RequestParam actorUserId: UUID?, @RequestParam action: String?, @RequestParam objectType: String?,
        @RequestParam objectId: String?, @RequestParam outcome: String?, @RequestParam from: Instant?, @RequestParam to: Instant?,
        @RequestParam page: Int?, @RequestParam size: Int?,
    ): PageResponse<AuditEventView> =
        query.search(orgId, AuditFilter(actorUserId, action, objectType, objectId, outcome, from, to), PageRequest.of(page, size))

    @GetMapping("/{id}")
    fun get(@PathVariable orgId: UUID, @PathVariable id: UUID): AuditEventView = query.get(orgId, id)
}
