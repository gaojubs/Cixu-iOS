package expo.modules.cixu

import android.net.Uri
import android.util.Log
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.withContext
import java.io.File
import java.util.concurrent.Executors

/**
 * Reads any word or sentence with the voice Alba, on the phone itself, like
 * CixuVoiceModule.swift on iPhone. src/transcription.js turns the text into signs
 * for sounds, and scripts/build-voice.py makes the two models.
 */
class VoiceModule : Module() {
  private val queue = Executors.newSingleThreadExecutor().asCoroutineDispatcher()
  private val voice by lazy {
    try {
      Voice((appContext.reactContext ?: throw Exceptions.ReactContextLost()).assets)
    } catch (error: Throwable) {
      Log.e(TAG, "Only the voice of the system is left", error)
      null
    }
  }

  override fun definition() = ModuleDefinition {
    Name("CixuVoice")

    // Opening the models takes a moment, so the app asks for it early.
    AsyncFunction("prepare") Coroutine { ->
      withContext(queue) {
        val start = System.nanoTime()
        val ready = voice?.samples(listOf(1, 0, 120, 0, 59, 0, 10, 0, 2)) != null
        Log.i(TAG, "The voice is ready after ${(System.nanoTime() - start) / 1_000_000} ms")
        ready
      }
    }

    // Writes a sound file, which whoever asked for it deletes again.
    AsyncFunction("speak") Coroutine { signs: List<Int>, file: Uri ->
      withContext(queue) {
        val start = System.nanoTime()
        val samples = voice?.samples(signs)?.let(Voice::levelled) ?: FloatArray(0)
        if (samples.isNotEmpty()) {
          File(requireNotNull(file.path)).writeBytes(Voice.wav(samples))
          Log.i(TAG, "${samples.size / 22} ms of speech after ${(System.nanoTime() - start) / 1_000_000} ms")
        }
        samples.isNotEmpty()
      }
    }

    OnDestroy { queue.close() }
  }

  private companion object {
    const val TAG = "CixuVoice"
  }
}
