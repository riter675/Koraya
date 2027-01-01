package com.fincore.guidance

import com.fincore.authorization.AccessGuard
import com.fincore.authorization.Permission
import com.fincore.shared.features.Feature
import com.fincore.shared.features.FeatureFlags
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.NotNull
import org.springframework.transaction.annotation.Transactional
import org.springframework.stereotype.Service
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

data class CompleteMonthReviewRequest(val acknowledgeOpenItems: Boolean = false)
data class InsightFeedbackRequest(@field:NotNull val insight: RatedInsight? = null, @field:NotNull val period: String? = null, @field:NotNull val useful: Boolean? = null)

/** Which optional features are on for this space, so the clients hide what the server would refuse. */
data class SpaceFeatures(val firstOperation: Boolean, val monthlySummary: Boolean, val monthReview: Boolean)

@Service
class SpaceFeaturesService(private val guard: AccessGuard, private val flags: FeatureFlags) {
    @Transactional(readOnly = true)
    fun get(orgId: UUID): SpaceFeatures {
        guard.require(orgId, Permission.ORG_READ)
        val s = flags.states(orgId)
        return SpaceFeatures(s.getValue(Feature.FIRST_OPERATION), s.getValue(Feature.MONTHLY_SUMMARY), s.getValue(Feature.MONTH_REVIEW))
    }
}

@RestController
@RequestMapping("/api/v1/organizations/{orgId}")
@Tag(name = "Guidance")
class GuidanceController(
    private val firstSteps: FirstStepsService, private val reviews: MonthReviewService,
    private val feedback: InsightFeedbackService, private val features: SpaceFeaturesService,
) {
    @GetMapping("/features")
    fun spaceFeatures(@PathVariable orgId: UUID): SpaceFeatures = features.get(orgId)

    @GetMapping("/first-steps")
    @Operation(summary = "First useful actions for the caller's role, computed from what exists")
    fun firstSteps(@PathVariable orgId: UUID): FirstStepsView = firstSteps.get(orgId)

    @PostMapping("/first-steps/dismiss")
    fun dismissFirstSteps(@PathVariable orgId: UUID): FirstStepsView = firstSteps.dismiss(orgId)

    @GetMapping("/month-review")
    @Operation(summary = "What is left to look at for a finished month (YYYY-MM; the last one by default)")
    fun monthReview(@PathVariable orgId: UUID, @RequestParam(required = false) month: String?): MonthReviewView = reviews.get(orgId, month)

    @PutMapping("/month-review/{month}")
    @Operation(summary = "Record that the month was reviewed. Not an accounting close: nothing is locked.")
    fun completeMonthReview(@PathVariable orgId: UUID, @PathVariable month: String, @RequestBody(required = false) body: CompleteMonthReviewRequest?): MonthReviewView =
        reviews.complete(orgId, month, body?.acknowledgeOpenItems ?: false)

    @DeleteMapping("/month-review/{month}")
    fun reopenMonthReview(@PathVariable orgId: UUID, @PathVariable month: String): MonthReviewView = reviews.reopen(orgId, month)

    @GetMapping("/insight-feedback")
    fun insightFeedback(@PathVariable orgId: UUID, @RequestParam insight: RatedInsight, @RequestParam period: String): InsightFeedbackView =
        feedback.get(orgId, insight, period)

    @PutMapping("/insight-feedback")
    fun rateInsight(@PathVariable orgId: UUID, @Valid @RequestBody body: InsightFeedbackRequest): InsightFeedbackView =
        feedback.answer(orgId, body.insight!!, body.period!!, body.useful!!)
}
