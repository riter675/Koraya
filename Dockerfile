# Runtime image. The jar is built (and tested) beforehand by `./gradlew bootJar` (locally or in CI),
# so the image contains no build tooling and no source code.
# Pinned by digest (supply chain): bump the tag and digest together, then let the CI image scan pass.
FROM eclipse-temurin:21-jre-alpine@sha256:5d7689f47d670aca766b9503a70bccc2d73b4eb9221ae8f714ae958313c4ce70
# Apply Alpine security fixes published after the base image was built (the CI image scan fails on fixable HIGH/CRITICAL).
RUN apk upgrade --no-cache && addgroup -S fincore && adduser -S -G fincore -H -s /sbin/nologin fincore
WORKDIR /app
COPY --chown=fincore:fincore build/libs/fintech-core.jar /app/app.jar
USER fincore
EXPOSE 8080
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
HEALTHCHECK --interval=15s --timeout=3s --start-period=40s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/actuator/health/liveness || exit 1
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
