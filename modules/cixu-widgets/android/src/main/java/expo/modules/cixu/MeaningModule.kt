package expo.modules.cixu

import android.util.Log
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.withContext
import java.util.concurrent.Executors

/**
 * Finds words by what they mean, like CixuMeaningModule.swift on iPhone. Nothing
 * leaves the phone. scripts/build-meaning.py makes the model and the rows.
 */
class MeaningModule : Module() {
  private val queue = Executors.newSingleThreadExecutor().asCoroutineDispatcher()
  private val search by lazy {
    try {
      MeaningSearch((appContext.reactContext ?: throw Exceptions.ReactContextLost()).assets)
    } catch (error: Throwable) {
      Log.e(TAG, "The search has to do without the model", error)
      null
    }
  }

  override fun definition() = ModuleDefinition {
    Name("CixuMeaning")

    // The first use of a model takes a moment, so the search page asks early.
    AsyncFunction("prepare") Coroutine { ->
      withContext(queue) {
        val start = System.nanoTime()
        search?.nearest("好", 1, emptyList())
        Log.i(TAG, "Edition ${search?.edition} is ready after ${(System.nanoTime() - start) / 1_000_000} ms")
        search?.edition ?: 0
      }
    }

    // Three numbers for each word: its rank in the dictionary, which of its
    // meanings fits best, and how well. First the closest words, then those
    // of the ranks in "others" that are not among them.
    AsyncFunction("nearest") Coroutine { text: String, limit: Int, others: List<Int> ->
      withContext(queue) { search?.nearest(text, limit, others) ?: emptyList() }
    }

    OnDestroy { queue.close() }
  }

  private companion object {
    const val TAG = "CixuMeaning"
  }
}
