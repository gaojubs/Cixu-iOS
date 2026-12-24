package expo.modules.cixu

import android.app.Activity
import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.io.File

/**
 * Asks where to keep a file, and puts it there. The share sheet of the iPhone
 * can do that too, the one of Android cannot.
 */
class SaveModule : Module() {
  private class Task(val file: Uri, val promise: Promise)

  private var task: Task? = null
  private val resolver: ContentResolver
    get() = (appContext.reactContext ?: throw Exceptions.ReactContextLost()).contentResolver

  override fun definition() = ModuleDefinition {
    Name("CixuSave")

    // Says whether the file was saved. Whoever leaves the dialog did not want to.
    AsyncFunction("save") { file: Uri, name: String, type: String, promise: Promise ->
      val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
        .setType(type).putExtra(Intent.EXTRA_TITLE, name)
      appContext.throwingActivity.startActivityForResult(intent, REQUEST)
      task?.promise?.resolve(false)
      task = Task(file, promise)
    }

    OnActivityResult { _, (request, result, intent) ->
      val task = task
      if (request != REQUEST || task == null) return@OnActivityResult
      this@SaveModule.task = null
      val place = intent?.data
      if (result != Activity.RESULT_OK || place == null) task.promise.resolve(false)
      else appContext.backgroundCoroutineScope.launch(Dispatchers.IO) { copy(task, place) }
    }
  }

  private fun copy(task: Task, place: Uri) = try {
    // First what is to be saved, because opening the other file empties it.
    val bytes = File(requireNotNull(task.file.path)).readBytes()
    requireNotNull(resolver.openOutputStream(place, "wt")).use { it.write(bytes) }
    task.promise.resolve(true)
  } catch (error: Exception) {
    // The dialog has made a file already. Only an empty one is of no use to
    // anybody: it may also be an older file that was to be replaced.
    runCatching {
      val size = resolver.openFileDescriptor(place, "r")?.use { it.statSize }
      if (size == 0L) DocumentsContract.deleteDocument(resolver, place)
    }
    task.promise.reject(CodedException("The file is not saved", error))
  }

  private companion object {
    const val REQUEST = 4171
  }
}
