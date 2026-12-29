package app.tivitube

import android.content.Context
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import org.json.JSONObject

/** Tells Android what plays, and passes the play and pause keys of the remote and of the voice assistant to the page. */
class MediaKeys(context: Context, private val onAction: (String, Double) -> Unit) {
    private val session = MediaSession(context, "TiviTube").apply {
        setCallback(object : MediaSession.Callback() {
            override fun onPlay() = onAction("play", 0.0)
            override fun onPause() = onAction("pause", 0.0)
            override fun onStop() = onAction("pause", 0.0)
            override fun onSkipToNext() = onAction("nexttrack", 0.0)
            override fun onSkipToPrevious() = onAction("previoustrack", 0.0)
            override fun onSeekTo(position: Long) = onAction("seekto", position / 1000.0)
        })
    }

    /** @param state as src/android/media.js sends it, null when no video is open */
    fun show(state: JSONObject?) {
        session.isActive = state != null
        if (state == null) return

        val duration = if (state.has("duration")) (state.getDouble("duration") * 1000).toLong() else -1
        session.setMetadata(MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, state.optString("title"))
            .putString(MediaMetadata.METADATA_KEY_ARTIST, state.optString("artist"))
            .putLong(MediaMetadata.METADATA_KEY_DURATION, duration).build())

        val actions = state.optJSONArray("actions")?.let { list -> List(list.length(), list::getString) } ?: emptyList()
        var allowed = PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_STOP
        if (duration > 0) allowed = allowed or PlaybackState.ACTION_SEEK_TO
        if ("nexttrack" in actions) allowed = allowed or PlaybackState.ACTION_SKIP_TO_NEXT
        if ("previoustrack" in actions) allowed = allowed or PlaybackState.ACTION_SKIP_TO_PREVIOUS
        val playing = state.optBoolean("playing")
        session.setPlaybackState(PlaybackState.Builder().setActions(allowed).setState(
            if (playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
            (state.optDouble("position", 0.0) * 1000).toLong(), if (playing) state.optDouble("speed", 1.0).toFloat() else 0f
        ).build())
    }

    fun release() = session.release()
}
