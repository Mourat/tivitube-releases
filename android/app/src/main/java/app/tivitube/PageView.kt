package app.tivitube

import android.annotation.SuppressLint
import android.content.Context
import android.util.Log
import android.view.View
import android.webkit.MimeTypeMap
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.UserAgentMetadata
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewFeature
import java.io.ByteArrayInputStream
import java.io.FileNotFoundException

const val YOUTUBE = "https://www.youtube.com"

/** The pages of this app stand under YouTube's address, so their requests carry the headers of the site. The site itself is never opened. */
const val PAGES = "$YOUTUBE/tivitube/"

/** A web view that asks YouTube as a browser on a computer, for the pages of the site, and keeps playing when the app is not on the screen. */
@SuppressLint("SetJavaScriptEnabled", "ViewConstructor")
open class PageView(context: Context, asComputer: Boolean = true) : WebView(context) {
    init {
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.textZoom = 100

        if (asComputer) nameComputer()
    }

    private fun nameComputer() {
        val version = Regex("""Chrome/(\d+)""").find(settings.userAgentString)?.groupValues?.get(1) ?: "149"
        settings.userAgentString = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/$version.0.0.0 Safari/537.36"
        if (WebViewFeature.isFeatureSupported(WebViewFeature.USER_AGENT_METADATA)) {
            val brands = listOf("Chromium" to version, "Google Chrome" to version, "Not_A Brand" to "24").map { (brand, major) ->
                UserAgentMetadata.BrandVersion.Builder().setBrand(brand).setMajorVersion(major).setFullVersion("$major.0.0.0").build()
            }
            WebSettingsCompat.setUserAgentMetadata(settings, UserAgentMetadata.Builder()
                .setBrandVersionList(brands).setFullVersion("$version.0.0.0")
                .setPlatform("Linux").setPlatformVersion("").setArchitecture("x86").setBitness(64).setModel("").setMobile(false).build())
        }
    }

    /** Chromium stops the video of a hidden page. The page learns nothing about it, the app pauses the video where it wants to. */
    override fun onWindowVisibilityChanged(visibility: Int) = super.onWindowVisibilityChanged(View.VISIBLE)
}

open class PageClient(private val context: Context) : WebViewClient() {
    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        val url = request.url.toString()
        return when {
            url.startsWith(PAGES) -> asset(request.url.path!!.removePrefix("/"))
            request.method != "GET" -> null
            // The way of a browser that opens a page. Its cookies are not kept
            request.requestHeaders.keys.any { it.equals("X-Cookie", true) } -> relay(url, request.requestHeaders.mapKeys { (name) ->
                if (name.equals("X-Cookie", true)) "Cookie" else name
            }.filterKeys { !it.equals("Referer", true) && !it.equals("Origin", true) } + mapOf(
                "Sec-Fetch-Dest" to "document", "Sec-Fetch-Mode" to "navigate", "Sec-Fetch-Site" to "none", "Sec-Fetch-User" to "?1"
            ))
            // The script for the token and the search suggestions: the page may read them only with this header in the answer
            url.startsWith("https://www.google.com/js/") || url.startsWith("https://suggestqueries-clients6.youtube.com/") ->
                relay(url, request.requestHeaders)
            else -> null
        }
    }

    private fun asset(path: String): WebResourceResponse {
        val type = when (val extension = path.substringAfterLast('.')) {
            "js", "mjs" -> "text/javascript"
            "json" -> "application/json"
            "br" -> "application/octet-stream"
            else -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension) ?: "application/octet-stream"
        }
        return try {
            WebResourceResponse(type, if (type.startsWith("text/")) "utf-8" else null, 200, "OK", emptyMap(), context.assets.open(path))
        } catch (_: FileNotFoundException) {
            WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))
        }
    }

    private fun relay(url: String, headers: Map<String, String>): WebResourceResponse? = try {
        val answer = Net.fetch("GET", url, headers.filterKeys { !it.equals("Accept-Encoding", true) }, null)
        WebResourceResponse(answer.type.substringBefore(';').ifEmpty { "text/plain" }, "utf-8", answer.status, "Answer",
            mapOf("Access-Control-Allow-Origin" to "*"), ByteArrayInputStream(answer.body))
    } catch (error: Exception) {
        Log.w("TiviTube", "No answer from ${url.substringBefore('?')}", error)
        null
    }

}
