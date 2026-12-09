plugins {
    kotlin("jvm") version "2.3.21"
    kotlin("plugin.spring") version "2.3.21"
    id("org.springframework.boot") version "4.1.3"
    id("io.spring.dependency-management") version "1.1.7"
}

// Exact resolved versions are recorded in gradle.lockfile (reproducible builds, input of the CI dependency scan).
// After changing a dependency: ./gradlew dependencies --write-locks
dependencyLocking {
    lockAllConfigurations()
}

group = "com.fincore"
version = "0.1.0-SNAPSHOT"

java {
    toolchain { languageVersion = JavaLanguageVersion.of(21) }
}

repositories { mavenCentral() }

// Security override of the Boot 4.1.3 BOM: OpenTelemetry 1.62.0 has CVE-2026-118259 (quadratic CPU in W3C
// tracestate parsing; the header comes from callers). Remove once the Boot BOM ships >= 1.67.0.
extra["opentelemetry.version"] = "1.67.0"


dependencies {
    implementation("org.springframework.boot:spring-boot-starter-webmvc")
    implementation("org.springframework.boot:spring-boot-starter-security")
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.springframework.boot:spring-boot-starter-flyway")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation("org.springframework.boot:spring-boot-starter-mail")
    implementation("org.flywaydb:flyway-database-postgresql")
    implementation("io.micrometer:micrometer-registry-prometheus")
    implementation("org.springframework.boot:spring-boot-starter-opentelemetry")
    implementation("tools.jackson.module:jackson-module-kotlin")
    implementation("org.jetbrains.kotlin:kotlin-reflect")
    implementation("org.springdoc:springdoc-openapi-starter-webmvc-ui:3.1.1")
    implementation("org.bouncycastle:bcprov-jdk18on:1.87")
    implementation("org.apache.commons:commons-csv:1.14.1")
    implementation("org.apache.poi:poi-ooxml:5.5.1")
    runtimeOnly("org.postgresql:postgresql")

    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.springframework.boot:spring-boot-starter-webmvc-test")
    testImplementation("org.springframework.boot:spring-boot-testcontainers")
    testImplementation("org.testcontainers:testcontainers-postgresql")
    testImplementation("org.testcontainers:testcontainers-junit-jupiter")
    testImplementation("org.jetbrains.kotlin:kotlin-test-junit5")
    testImplementation("com.tngtech.archunit:archunit-junit5:1.4.2")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

kotlin {
    compilerOptions {
        freeCompilerArgs.addAll("-Xjsr305=strict", "-Xannotation-default-target=param-property")
        allWarningsAsErrors = false
    }
}

tasks.withType<Test> {
    useJUnitPlatform()
    maxParallelForks = 1
    testLogging {
        events("failed", "skipped")
        exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
        showStandardStreams = false
    }
    systemProperty("spring.profiles.active", "test")
}

tasks.named<Test>("test") {
    useJUnitPlatform { excludeTags("perf", "engine") }
}

// Tests against real external engines (ClamAV): ./gradlew engineTest. Pulls a ~400 MB image, so not in `test`.
tasks.register<Test>("engineTest") {
    description = "Runs the scanner against a real ClamAV engine in a container."
    group = "verification"
    testClassesDirs = sourceSets["test"].output.classesDirs
    classpath = sourceSets["test"].runtimeClasspath
    useJUnitPlatform { includeTags("engine") }
    outputs.upToDateWhen { false }
}

// Measurements on synthetic volume (ADR-0017): ./gradlew perfTest [-Pperf.rows=500000]; report in build/perf/report.md
tasks.register<Test>("perfTest") {
    description = "Seeds synthetic volume and records query plans and latencies."
    group = "verification"
    testClassesDirs = sourceSets["test"].output.classesDirs
    classpath = sourceSets["test"].runtimeClasspath
    useJUnitPlatform { includeTags("perf") }
    systemProperty("perf.rows", (findProperty("perf.rows") ?: "500000").toString())
    maxHeapSize = "2g"
    outputs.upToDateWhen { false }
}

tasks.named<org.springframework.boot.gradle.tasks.bundling.BootJar>("bootJar") {
    archiveFileName = "fintech-core.jar"
}
tasks.named<Jar>("jar") { enabled = false }
