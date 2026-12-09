package com.fincore.shared.api

import com.fincore.shared.domain.BusinessRuleException
import com.fincore.shared.domain.ConflictException
import com.fincore.shared.domain.DomainException
import com.fincore.shared.domain.ForbiddenException
import com.fincore.shared.domain.NotFoundException
import com.fincore.shared.domain.ServiceUnavailableException
import com.fincore.shared.domain.TooManyRequestsException
import com.fincore.shared.domain.UnauthorizedException
import com.fincore.shared.domain.ValidationException
import jakarta.servlet.http.HttpServletRequest
import org.slf4j.LoggerFactory
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.dao.OptimisticLockingFailureException
import org.springframework.dao.PessimisticLockingFailureException
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.security.access.AccessDeniedException
import org.springframework.web.HttpMediaTypeNotSupportedException
import org.springframework.web.HttpRequestMethodNotSupportedException
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.MissingRequestHeaderException
import org.springframework.web.bind.MissingServletRequestParameterException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.HandlerMethodValidationException
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException
import org.springframework.web.multipart.MaxUploadSizeExceededException
import org.springframework.web.multipart.MultipartException
import org.springframework.web.multipart.support.MissingServletRequestPartException
import org.springframework.web.servlet.resource.NoResourceFoundException
import java.net.URI

/**
 * Converts every failure into an RFC 9457 Problem Details response.
 * Stack traces, SQL and exception messages from infrastructure are never exposed.
 */
@RestControllerAdvice
class ProblemDetailsHandler {
    private val log = LoggerFactory.getLogger(javaClass)

    @ExceptionHandler(DomainException::class)
    fun domain(ex: DomainException, req: HttpServletRequest): ResponseEntity<ProblemDetail> {
        val status = when (ex) {
            is ValidationException -> HttpStatus.UNPROCESSABLE_CONTENT
            is BusinessRuleException -> HttpStatus.UNPROCESSABLE_CONTENT
            is NotFoundException -> HttpStatus.NOT_FOUND
            is ConflictException -> HttpStatus.CONFLICT
            is ForbiddenException -> HttpStatus.FORBIDDEN
            is UnauthorizedException -> HttpStatus.UNAUTHORIZED
            is TooManyRequestsException -> HttpStatus.TOO_MANY_REQUESTS
            is ServiceUnavailableException -> HttpStatus.SERVICE_UNAVAILABLE
        }
        val pd = problem(status, ex.code, ex.message, req)
        if (ex is ValidationException && ex.fieldErrors.isNotEmpty()) pd.setProperty("errors", ex.fieldErrors)
        val builder = ResponseEntity.status(status)
        if (ex is TooManyRequestsException) builder.header("Retry-After", ex.retryAfterSeconds.toString())
        if (ex is ServiceUnavailableException && ex.retryAfterSeconds != null) builder.header("Retry-After", ex.retryAfterSeconds.toString())
        return builder.body(pd)
    }

    @ExceptionHandler(MethodArgumentNotValidException::class)
    fun invalidBody(ex: MethodArgumentNotValidException, req: HttpServletRequest): ResponseEntity<ProblemDetail> {
        val errors = ex.bindingResult.fieldErrors.associate { it.field to (it.defaultMessage ?: "invalid") }
        val pd = problem(HttpStatus.UNPROCESSABLE_CONTENT, "VALIDATION_ERROR", "The request contains invalid fields.", req)
        pd.setProperty("errors", errors)
        return ResponseEntity.unprocessableContent().body(pd)
    }

    @ExceptionHandler(HandlerMethodValidationException::class)
    fun invalidParams(ex: HandlerMethodValidationException, req: HttpServletRequest): ResponseEntity<ProblemDetail> {
        val errors = ex.parameterValidationResults.associate {
            (it.methodParameter.parameterName ?: "parameter") to (it.resolvableErrors.firstOrNull()?.defaultMessage ?: "invalid")
        }
        val pd = problem(HttpStatus.UNPROCESSABLE_CONTENT, "VALIDATION_ERROR", "The request contains invalid parameters.", req)
        pd.setProperty("errors", errors)
        return ResponseEntity.unprocessableContent().body(pd)
    }

    @ExceptionHandler(
        HttpMessageNotReadableException::class,
        MethodArgumentTypeMismatchException::class,
        MissingServletRequestParameterException::class,
        MissingRequestHeaderException::class,
        MissingServletRequestPartException::class,
    )
    fun badRequest(ex: Exception, req: HttpServletRequest): ResponseEntity<ProblemDetail> {
        val detail = when (ex) {
            is MissingServletRequestParameterException -> "Missing required parameter '${ex.parameterName}'."
            is MissingRequestHeaderException -> "Missing required header '${ex.headerName}'."
            is MissingServletRequestPartException -> "Missing required part '${ex.requestPartName}'."
            is MethodArgumentTypeMismatchException -> "Parameter '${ex.name}' has an invalid value."
            else -> "The request body is malformed or has invalid types."
        }
        return ResponseEntity.badRequest().body(problem(HttpStatus.BAD_REQUEST, "MALFORMED_REQUEST", detail, req))
    }

    @ExceptionHandler(MaxUploadSizeExceededException::class)
    fun tooLarge(ex: MaxUploadSizeExceededException, req: HttpServletRequest) =
        ResponseEntity.status(HttpStatus.CONTENT_TOO_LARGE)
            .body(problem(HttpStatus.CONTENT_TOO_LARGE, "FILE_TOO_LARGE", "The uploaded file exceeds the maximum allowed size.", req))

    @ExceptionHandler(MultipartException::class)
    fun multipart(ex: MultipartException, req: HttpServletRequest) =
        ResponseEntity.badRequest().body(problem(HttpStatus.BAD_REQUEST, "MALFORMED_REQUEST", "Invalid multipart request.", req))

    @ExceptionHandler(HttpRequestMethodNotSupportedException::class)
    fun method(ex: HttpRequestMethodNotSupportedException, req: HttpServletRequest) =
        ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED)
            .body(problem(HttpStatus.METHOD_NOT_ALLOWED, "METHOD_NOT_ALLOWED", "HTTP method not supported for this resource.", req))

    @ExceptionHandler(HttpMediaTypeNotSupportedException::class)
    fun mediaType(ex: HttpMediaTypeNotSupportedException, req: HttpServletRequest) =
        ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE)
            .body(problem(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "UNSUPPORTED_MEDIA_TYPE", "Unsupported content type.", req))

    @ExceptionHandler(NoResourceFoundException::class)
    fun noResource(ex: NoResourceFoundException, req: HttpServletRequest) =
        ResponseEntity.status(HttpStatus.NOT_FOUND).body(problem(HttpStatus.NOT_FOUND, "NOT_FOUND", "Resource not found.", req))

    @ExceptionHandler(AccessDeniedException::class)
    fun denied(ex: AccessDeniedException, req: HttpServletRequest) =
        ResponseEntity.status(HttpStatus.FORBIDDEN)
            .body(problem(HttpStatus.FORBIDDEN, "FORBIDDEN", "You are not allowed to perform this operation.", req))

    @ExceptionHandler(OptimisticLockingFailureException::class, PessimisticLockingFailureException::class)
    fun concurrent(ex: Exception, req: HttpServletRequest): ResponseEntity<ProblemDetail> {
        log.info("Concurrent modification rejected: {}", ex.javaClass.simpleName)
        return ResponseEntity.status(HttpStatus.CONFLICT).body(
            problem(HttpStatus.CONFLICT, "CONCURRENT_MODIFICATION", "The resource was modified concurrently. Reload and retry.", req),
        )
    }

    @ExceptionHandler(DataIntegrityViolationException::class)
    fun integrity(ex: DataIntegrityViolationException, req: HttpServletRequest): ResponseEntity<ProblemDetail> {
        // Constraint names are logged for operators, never returned to clients.
        log.warn("Data integrity violation: {}", ex.mostSpecificCause.javaClass.simpleName)
        return ResponseEntity.status(HttpStatus.CONFLICT).body(
            problem(HttpStatus.CONFLICT, "INTEGRITY_CONFLICT", "The operation conflicts with existing data.", req),
        )
    }

    @ExceptionHandler(Exception::class)
    fun unexpected(ex: Exception, req: HttpServletRequest): ResponseEntity<ProblemDetail> {
        log.error("Unhandled error on {} {}", req.method, req.requestURI, ex)
        return ResponseEntity.internalServerError().body(
            problem(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", "An unexpected error occurred.", req),
        )
    }

    companion object {
        const val TYPE_BASE = "https://docs.fincore.local/errors/"

        fun problem(status: HttpStatus, code: String, detail: String, req: HttpServletRequest): ProblemDetail {
            val pd = ProblemDetail.forStatusAndDetail(status, detail)
            pd.type = URI.create(TYPE_BASE + code.lowercase().replace('_', '-'))
            pd.title = status.reasonPhrase
            pd.instance = URI.create(req.requestURI)
            pd.setProperty("code", code)
            pd.setProperty("traceId", CorrelationIdFilter.current() ?: req.getAttribute(CorrelationIdFilter.MDC_KEY))
            return pd
        }
    }
}
