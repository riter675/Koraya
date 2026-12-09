package com.fincore.shared.infrastructure

import org.slf4j.MDC

/** Read access to the current request correlation id, independent of the web layer. */
object RequestContext {
    const val REQUEST_ID_KEY = "requestId"

    fun requestId(): String? = MDC.get(REQUEST_ID_KEY)
}
