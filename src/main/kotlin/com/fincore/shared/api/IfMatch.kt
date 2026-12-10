package com.fincore.shared.api

import com.fincore.shared.domain.ValidationException

/**
 * Version carried by an If-Match header (`"3"`, `W/"3"` or `3`). Editable resources return it as their ETag, and every
 * update must send it back: an update based on a stale read is refused (CONCURRENT_MODIFICATION) instead of being lost.
 */
fun ifMatchVersion(ifMatch: String): Long = ifMatch.trim().removePrefix("W/").trim('"').toLongOrNull()
    ?: throw ValidationException("If-Match must contain the resource version", code = "INVALID_IF_MATCH")
