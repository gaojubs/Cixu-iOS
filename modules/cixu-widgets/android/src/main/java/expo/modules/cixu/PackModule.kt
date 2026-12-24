package expo.modules.cixu

import android.annotation.SuppressLint
import android.net.Uri
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.DataInputStream
import java.io.File
import java.io.InputStream

/**
 * Takes a file out of the package of the app, or a part of it. Expo would lay a
 * copy of each whole file beside the package first, and the recordings alone
 * have 140 MB.
 */
class PackModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CixuPack")

    // Says how many bytes it wrote. A length of 0 stands for everything.
    AsyncFunction("extract") Coroutine { name: String, start: Int, length: Int, file: Uri ->
      withContext(Dispatchers.IO) {
        open(name).use { source ->
          File(requireNotNull(file.path)).outputStream().use { target ->
            if (length == 0) source.copyTo(target)
            else {
              // It only moves on in the package, it does not read all before it.
              check(source.skip(start.toLong()) == start.toLong()) { "$name ends before $start" }
              target.write(ByteArray(length).also(DataInputStream(source)::readFully))
              length.toLong()
            }
          }
        }
      }
    }
  }

  // Metro names the files, so there is no constant for them.
  @SuppressLint("DiscouragedApi")
  private fun open(name: String): InputStream {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    return context.resources.openRawResource(context.resources.getIdentifier(name, "raw", context.packageName))
  }
}
