# Runtime image. The jar is built (and tested) beforehand by `./gradlew bootJar` (locally or in CI),
# so the image contains no build tooling and no source code.
FROM eclipse-temurin:21-jre-alpine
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
