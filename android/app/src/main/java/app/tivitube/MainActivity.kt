package app.tivitube

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.util.Base64
import android.view.KeyEvent
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.widget.FrameLayout
import android.window.OnBackInvokedDispatcher
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import org.json.JSONObject
import java.util.concurrent.Executors

/** The one screen: the pages of TiviTube, and what they need from Android. The other side of the messages is src/android/bridge.js. */
class MainActivity : Activity() {
    private lateinit var page: PageView
    private lateinit var tokens: TokenMaker
    private lateinit var updater: Updater
    private lateinit var mediaKeys: MediaKeys
    private lateinit var voice: Voice
    private val requests = Executors.newFixedThreadPool(6)

    private var toPage: JavaScriptReplyProxy? = null
    private var address: String? = null

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        CookieManager.getInstance().setAcceptCookie(false)
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        page = PageView(this)
        tokens = TokenMaker(this)
        updater = Updater(this)
        mediaKeys = MediaKeys(this) { name, seconds -> tell("media", JSONObject().put("action", name).put("seconds", seconds)) }
        voice = Voice(this) { tell("words", it) }
        setContentView(FrameLayout(this).apply { addView(page) })

        page.setBackgroundColor(getColor(R.color.background))
        page.webViewClient = object : PageClient(this) {
            // A TV has no browser to open other pages in
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = !request.url.toString().startsWith(PAGES)
        }
        WebViewCompat.addWebMessageListener(page, "tivitubeAndroid", setOf(YOUTUBE)) { _, message, _, isMainFrame, reply ->
            if (isMainFrame) {
                toPage = reply
                receive(JSONObject(message.data!!))
            }
        }

        if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, ::goBack)

        address = addressOf(intent)
        page.loadUrl("${PAGES}index.html")
        page.requestFocus()
    }

    // The page itself always counts as visible, see PageView
    override fun onStart() {
        super.onStart()
        tell("shown", true)
    }

    /** The web view keeps this key from the page */
    override fun onKeyUp(code: Int, event: KeyEvent): Boolean {
        if (code != KeyEvent.KEYCODE_MENU) return super.onKeyUp(code, event)
        tell("menu", true)
        return true
    }

    override fun onStop() {
        super.onStop()
        voice.stop()
        tell("shown", false)
    }

    override fun onDestroy() {
        mediaKeys.release()
        page.destroy()
        requests.shutdownNow()
        super.onDestroy()
    }

    // #region Messages

    private fun receive(message: JSONObject) {
        val id = message.optInt("id")
        when (message.getString("name")) {
            "ready" -> {
                address?.let { tell("address", it) }
                address = null
                tokens.prepare()
            }
            "fetch" -> inBackground(id) {
                val headers = message.getJSONObject("headers")
                val answer = Net.fetch(
                    message.getString("method"), message.getString("url"), headers.keys().asSequence().associateWith(headers::getString),
                    if (message.has("body")) Base64.decode(message.getString("body"), Base64.NO_WRAP) else null
                )
                JSONObject().put("status", answer.status).put("type", answer.type).put("body", Base64.encodeToString(answer.body, Base64.NO_WRAP))
            }
            "token" -> tokens.make(message.getString("script")) { answer(id, it) }
            "mint" -> tokens.mint(message.getString("video")) { answer(id, it) }
            "awake" -> if (message.getBoolean("on")) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            "playback" -> mediaKeys.show(message.optJSONObject("state"))
            "hasVoice" -> answer(id, Result.success(voice.isAvailable()))
            "hearVoice" -> voice.hear { answer(id, it) }
            "stopVoice" -> voice.stop()
            "update" -> inBackground(id) { updater.install(message.getString("url")) }
        }
    }

    private fun inBackground(id: Int, work: () -> Any?) = requests.execute {
        val result = runCatching(work)
        runOnUiThread { answer(id, result) }
    }

    private fun answer(id: Int, result: Result<Any?>) {
        val message = JSONObject().put("id", id)
        result.fold({ message.put("result", if (it == null || it == Unit) JSONObject.NULL else it) }, { message.put("error", it.message ?: it.javaClass.simpleName) })
        toPage?.postMessage(message.toString())
    }

    private fun tell(event: String, data: Any) {
        toPage?.postMessage(JSONObject().put("event", event).put("data", data).toString())
    }

    // #endregion

    /** The page closes what is open or goes back. Without anything left there the app goes to the background. */
    private fun goBack() = page.evaluateJavascript("window.tivitubeBack?.() ?? false") { if (it != "true") moveTaskToBack(true) }

    @Deprecated("Used before Android 13")
    @SuppressLint("GestureBackNavigation", "MissingSuperCall")
    override fun onBackPressed() = goBack()

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code == VOICE_REQUEST) voice.onPermission(results)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        addressOf(intent)?.let { tell("address", it) }
    }

    /** A link that was opened with this app */
    private fun addressOf(intent: Intent): String? = if (intent.action == Intent.ACTION_VIEW) intent.dataString else null
}
