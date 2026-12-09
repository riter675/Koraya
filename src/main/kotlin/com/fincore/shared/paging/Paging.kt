package com.fincore.shared.paging

data class PageResponse<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val totalItems: Long,
    val totalPages: Int,
) {
    companion object {
        fun <T> of(items: List<T>, page: PageRequest, total: Long) = PageResponse(
            items = items,
            page = page.page,
            size = page.size,
            totalItems = total,
            totalPages = if (total == 0L) 0 else ((total + page.size - 1) / page.size).toInt(),
        )
    }
}

/** Bounded pagination. Page size is capped so no endpoint can load unbounded collections. */
data class PageRequest(val page: Int, val size: Int) {
    val offset: Long get() = page.toLong() * size

    companion object {
        const val MAX_SIZE = 200

        fun of(page: Int?, size: Int?): PageRequest {
            val p = (page ?: 0)
            val s = (size ?: 50)
            if (p < 0 || p > 100_000) throw com.fincore.shared.domain.ValidationException("page must be between 0 and 100000")
            if (s < 1 || s > MAX_SIZE) throw com.fincore.shared.domain.ValidationException("size must be between 1 and $MAX_SIZE")
            return PageRequest(p, s)
        }
    }
}
