package app.tivitube

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.view.View.MeasureSpec
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/**
 * Runs YouTube's script that proves a real browser. It gets a web view of its own, that is new for each proof,
 * because the script looks at the whole page: it must not see the pages and the data of the app.
 */
class TokenMaker(private val context: Context) {
    private val waiting = ArrayDeque<Pair<String, (Result<String>) -> Unit>>()
    private var running = false

    /** Made before it is needed, so that a video does not wait for it */
    private var spare: Page? = null

    /** The page of the last proof. It gives tokens for the next videos without a request */
    private var minter: Page? = null

    fun prepare() {
        if (minter == null) spare = spare ?: Page()
    }

    fun mint(video: String, onDone: (Result<String>) -> Unit) =
        minter?.mint(video, onDone) ?: onDone(Result.failure(Exception("There is no proof yet")))

    fun make(script: String, onDone: (Result<String>) -> Unit) {
        waiting.addLast(script to onDone)
        next()
    }

    private fun next() {
        if (running) return
        val (script, onDone) = waiting.removeFirstOrNull() ?: return
        running = true

        val page = spare ?: Page()
        spare = null
        page.run(script) { result ->
            running = false
            if (result.isSuccess) {
                minter?.destroy()
                minter = page
            } else page.destroy()
            onDone(result)
            prepare()
            next()
        }
    }

    @SuppressLint("RequiresFeature")
    private inner class Page {
        // Under a name that is not its own the script gets a proof that YouTube refuses after a minute of the video
        private val view = PageView(context, asComputer = false)
        private var isLoaded = false
        private var script: String? = null
        private var onDone: ((Result<String>) -> Unit)? = null
        private val minting = HashMap<Int, (Result<String>) -> Unit>()
        private var lastMint = 0

        init {
            // The same address as the app's pages: without a profile of its own the script could read their storage
            if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) WebViewCompat.setProfile(view, "token")
            else view.settings.domStorageEnabled = false
            view.measure(MeasureSpec.makeMeasureSpec(1920, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(1080, MeasureSpec.EXACTLY))
            view.layout(0, 0, 1920, 1080)

            WebViewCompat.addWebMessageListener(view, "tivitubeToken", setOf(YOUTUBE)) { _, message, _: Uri, isMainFrame, _ ->
                if (isMainFrame) {
                    val answer = JSONObject(message.data!!)
                    val result = if (answer.has("token")) Result.success(answer.getString("token")) else Result.failure(Exception(answer.optString("error")))
                    if (answer.has("mint")) minting.remove(answer.getInt("mint"))?.invoke(result) else finish(result)
                }
            }
            view.webViewClient = object : PageClient(context) {
                override fun onPageFinished(view: WebView, url: String) {
                    isLoaded = true
                    start()
                }
            }
            view.loadDataWithBaseURL("$YOUTUBE/", "<!DOCTYPE html><html lang=\"en\"><head><title></title></head><body></body></html>", "text/html", "utf-8", null)
        }

        fun run(script: String, onDone: (Result<String>) -> Unit) {
            this.script = script
            this.onDone = onDone
            if (isLoaded) start()
            view.postDelayed({ finish(Result.failure(Exception("The token script did not answer"))) }, 25_000)
        }

        fun mint(video: String, onDone: (Result<String>) -> Unit) {
            val number = ++lastMint
            minting[number] = onDone
            view.evaluateJavascript(
                "(async()=>{const answer=(data)=>tivitubeToken.postMessage(JSON.stringify({mint:$number,...data}));" +
                    "try{answer({token:await mintToken(${JSONObject.quote(video)})})}catch(error){answer({error:String(error)})}})()", null
            )
            view.postDelayed({ minting.remove(number)?.invoke(Result.failure(Exception("The proof does not answer"))) }, 3_000)
        }

        fun destroy() = view.destroy()

        private fun start() {
            script?.let { view.evaluateJavascript(it, null) }
            script = null
        }

        private fun finish(result: Result<String>) {
            val onDone = onDone ?: return
            this.onDone = null
            onDone(result)
        }
    }
}
