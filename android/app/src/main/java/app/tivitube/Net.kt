package app.tivitube

import java.net.HttpURLConnection
import java.net.URL

/** Requests that the page cannot send itself, because it may not set their headers. */
object Net {
    class Answer(val status: Int, val type: String, val body: ByteArray)

    fun fetch(method: String, url: String, headers: Map<String, String>, body: ByteArray?): Answer {
        require(url.startsWith("https://"))
        val c = URL(url).openConnection() as HttpURLConnection
        c.requestMethod = method
        c.connectTimeout = 15_000
        c.readTimeout = 30_000
        c.useCaches = false
        headers.forEach(c::setRequestProperty)
        try {
            if (body != null) {
                c.doOutput = true
                c.setFixedLengthStreamingMode(body.size)
                c.outputStream.use { it.write(body) }
            }
            val status = c.responseCode
            val stream = if (status >= 400) c.errorStream else c.inputStream
            return Answer(status, c.contentType ?: "", stream?.use { it.readBytes() } ?: ByteArray(0))
        } finally {
            c.disconnect()
        }
    }
}
