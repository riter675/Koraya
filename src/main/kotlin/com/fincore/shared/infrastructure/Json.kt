package com.fincore.shared.infrastructure

import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.kotlinModule

/** Shared mapper for JSONB columns (independent of the HTTP mapper configuration). */
object Json {
    val mapper: JsonMapper = JsonMapper.builder().addModule(kotlinModule()).build()

    fun write(value: Any?): String = mapper.writeValueAsString(value)
}
