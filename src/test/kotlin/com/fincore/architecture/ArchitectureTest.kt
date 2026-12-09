package com.fincore.architecture

import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses
import com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices
import org.junit.jupiter.api.Test

/** Enforces module boundaries of the modular monolith (ADR-0001). */
class ArchitectureTest {
    private val classes = ClassFileImporter().withImportOption(ImportOption.DoNotIncludeTests()).importPackages("com.fincore")

    @Test
    fun `no cycles between business modules`() {
        slices().matching("com.fincore.(*)..").should().beFreeOfCycles().check(classes)
    }

    @Test
    fun `domain packages do not depend on web, persistence or Spring`() {
        noClasses().that().resideInAPackage("..domain..")
            .should().dependOnClassesThat().resideInAnyPackage("org.springframework..", "jakarta.servlet..", "..api..", "..infrastructure..")
            .check(classes)
    }

    @Test
    fun `application services do not depend on controllers`() {
        noClasses().that().resideInAPackage("..application..").should().dependOnClassesThat().resideInAPackage("..api..").check(classes)
    }

    @Test
    fun `shared kernel does not depend on business modules`() {
        noClasses().that().resideInAPackage("com.fincore.shared..")
            .should().dependOnClassesThat().resideInAnyPackage(
                "com.fincore.identity..", "com.fincore.organizations..", "com.fincore.imports..", "com.fincore.transactions..",
                "com.fincore.reconciliation..", "com.fincore.financialdata..", "com.fincore.audit..", "com.fincore.expenses..", "com.fincore.reports..", "com.fincore.developer..",
            ).check(classes)
    }
}
