package expo.modules.cixu

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.res.AssetManager
import android.os.Process
import java.io.FileNotFoundException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.nio.IntBuffer
import java.nio.channels.FileChannel

/** The networks of the app. ONNX Runtime computes them on the phone itself. */
internal object Models {
  private val environment by lazy { OrtEnvironment.getEnvironment().apply { setTelemetry(false) } }

  /** Files that the package holds as they are can be read in place, without a copy. */
  fun file(assets: AssetManager, name: String): ByteBuffer {
    val bytes = try {
      assets.openFd("cixu/$name").use {
        it.createInputStream().channel.map(FileChannel.MapMode.READ_ONLY, it.startOffset, it.declaredLength)
      }
    } catch (_: FileNotFoundException) {
      val all = assets.open("cixu/$name").use { it.readBytes() }
      ByteBuffer.allocateDirect(all.size).apply { put(all).flip() }
    }
    return bytes.order(ByteOrder.LITTLE_ENDIAN)
  }

  fun open(assets: AssetManager, name: String): OrtSession = OrtSession.SessionOptions().use { options ->
    // The slower half of the cores would only hold up the others.
    options.setIntraOpNumThreads((Runtime.getRuntime().availableProcessors() / 2).coerceIn(1, 4))
    options.addConfigEntry("session.intra_op.allow_spinning", "0")
    // These kernels need SME. Some processors promise it, emulated ones above
    // all, and then stop the app at the first such instruction.
    options.addConfigEntry("mlas.disable_kleidiai", "1")
    environment.createSession(file(assets, name), options)
  }

  fun tensor(numbers: IntArray, vararg shape: Long): OnnxTensor =
    OnnxTensor.createTensor(environment, IntBuffer.wrap(numbers), shape)

  fun tensor(numbers: FloatArray, vararg shape: Long): OnnxTensor =
    OnnxTensor.createTensor(environment, FloatBuffer.wrap(numbers), shape)

  /** Everything that a network says about these inputs, by its name. */
  fun run(model: OrtSession, vararg inputs: Pair<String, OnnxTensor>): Map<String, FloatArray> = try {
    OrtSession.RunOptions().use { options ->
      // A long sentence needs a lot of memory, but only for a moment. With 32 bits
      // nothing is kept for later, and asking to give it back is an error.
      if (Process.is64Bit()) options.addRunConfigEntry("memory.enable_memory_arena_shrinkage", "cpu:0")
      model.run(mapOf(*inputs), options).use { result ->
        result.associate { (name, value) ->
          val numbers = (value as OnnxTensor).floatBuffer
          name to FloatArray(numbers.remaining()).also { numbers.get(it) }
        }
      }
    }
  } finally {
    inputs.forEach { it.second.close() }
  }
}
