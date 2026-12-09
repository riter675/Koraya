package com.fincore.imports.infrastructure

import org.springframework.stereotype.Component

enum class ScanStatus { NOT_CONFIGURED, CLEAN, INFECTED, ERROR }

/** Malware scanning port (IMP-001 step 4). */
interface FileScanner {
    fun scan(bytes: ByteArray): ScanStatus
}

/**
 * Honest default: no antivirus engine is integrated yet, so files are recorded as NOT_CONFIGURED
 * (never as CLEAN). A ClamAV adapter is planned (see docs/implementation/IMPLEMENTATION_PLAN.md).
 * Uploaded files are parsed, never executed or served back with an executable content type.
 */
@Component
class NotConfiguredFileScanner : FileScanner {
    override fun scan(bytes: ByteArray) = ScanStatus.NOT_CONFIGURED
}
