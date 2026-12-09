package com.fincore.shared.security

import jakarta.servlet.http.HttpServletRequest

/** Request context used for sessions, audit and rate limiting. */
data class ClientInfo(val ip: String, val userAgent: String?) {
    companion object {
        fun from(req: HttpServletRequest): ClientInfo =
            // X-Forwarded-For is only honoured when server.forward-headers-strategy is configured
            // behind a trusted proxy; remoteAddr is authoritative here.
            ClientInfo(req.remoteAddr ?: "unknown", req.getHeader("User-Agent")?.take(256))
    }
}
