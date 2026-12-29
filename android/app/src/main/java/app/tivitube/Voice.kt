package app.tivitube

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer

const val VOICE_REQUEST = 1

/** Speech for the search. Google's own window (ACTION_RECOGNIZE_SPEECH) would lie over the page with a search field of its own. */
class Voice(private val activity: Activity, private val onWords: (String) -> Unit) : RecognitionListener {
    private var recognizer: SpeechRecognizer? = null
    /** Gets the words, or null when it was stopped */
    private var answer: ((Result<String?>) -> Unit)? = null

    fun isAvailable() = SpeechRecognizer.isRecognitionAvailable(activity)

    fun hear(answer: (Result<String?>) -> Unit) {
        finish(Result.success(null))
        this.answer = answer
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) start()
        else activity.requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), VOICE_REQUEST)
    }

    /** @param results empty: Android took the question away */
    fun onPermission(results: IntArray) = when {
        answer == null -> Unit
        results.isEmpty() -> stop()
        results[0] == PackageManager.PERMISSION_GRANTED -> start()
        else -> fail("permission")
    }

    fun stop() = finish(Result.success(null))

    private fun start() {
        recognizer = SpeechRecognizer.createSpeechRecognizer(activity).also {
            it.setRecognitionListener(this)
            it.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true))
        }
    }

    private fun finish(result: Result<String?>) {
        recognizer?.destroy()
        recognizer = null
        val waiting = answer
        answer = null
        waiting?.invoke(result)
    }

    private fun fail(reason: String) = finish(Result.failure(Exception(reason)))

    private fun wordsOf(results: Bundle?) = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim()?.ifEmpty { null }

    override fun onResults(results: Bundle?) = wordsOf(results)?.let { finish(Result.success(it)) } ?: fail("silence")

    override fun onPartialResults(results: Bundle?) {
        if (answer != null) wordsOf(results)?.let(onWords)
    }

    override fun onError(error: Int) = fail(when (error) {
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "permission"
        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "silence"
        else -> error.toString()
    })

    override fun onReadyForSpeech(params: Bundle?) = Unit
    override fun onBeginningOfSpeech() = Unit
    override fun onRmsChanged(level: Float) = Unit
    override fun onBufferReceived(buffer: ByteArray?) = Unit
    override fun onEndOfSpeech() = Unit
    override fun onEvent(type: Int, params: Bundle?) = Unit
}
