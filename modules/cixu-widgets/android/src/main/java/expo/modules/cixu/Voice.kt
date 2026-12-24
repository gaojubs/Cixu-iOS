package expo.modules.cixu

import android.content.res.AssetManager
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Text.onnx says how long each sign lasts and what it is like, and Sound.onnx
 * makes STEP samples for each step of that.
 */
internal class Voice(assets: AssetManager) {
  private val text = Models.open(assets, "Text.onnx")
  private val sound = Models.open(assets, "Sound.onnx")

  fun samples(signs: List<Int>): FloatArray {
    if (signs.size !in 4..1500) return FloatArray(0)
    // A voice without any variation sounds flat. The same text always gets the same.
    val chance = Chance()
    val count = signs.size
    val first = Models.run(
      text,
      "signs" to Models.tensor(signs.toIntArray(), 1, count.toLong()),
      "noise" to Models.tensor(FloatArray(2 * count) { chance.next() * .1f }, 1, 2, count.toLong())
    )
    val mean = first.getValue("mean")
    val spread = first.getValue("spread")
    // A sign for a pause between two sounds lasts no longer than a third of a second.
    val steps = first.getValue("length").flatMapIndexed { i, length ->
      List(ceil(exp(length)).coerceIn(1f, 60f).toInt()) { i }
    }
    if (steps.size >= 6000) return FloatArray(0)
    val columns = FloatArray(WIDTH * steps.size) { at ->
      val from = at / steps.size * count + steps[at % steps.size]
      mean[from] + spread[from] * chance.next() * .4f
    }
    // What is heard at one step depends on no more than 24 steps on either side.
    // Made piece by piece, it is the same, and a long text needs no more memory
    // than a short one.
    val samples = FloatArray(STEP * steps.size)
    for (start in steps.indices step PIECE) {
      val end = min(steps.size, start + PIECE)
      val from = maxOf(0, start - EDGE)
      val count = min(steps.size, end + EDGE) - from
      val piece = FloatArray(WIDTH * count) { at -> columns[at / count * steps.size + from + at % count] }
      Models.run(sound, "columns" to Models.tensor(piece, 1, WIDTH.toLong(), count.toLong()))
        .getValue("samples").copyInto(samples, STEP * start, STEP * (start - from), STEP * (end - from))
    }
    return samples
  }

  companion object {
    private const val RATE = 22_050
    private const val WIDTH = 192
    private const val STEP = 256
    private const val PIECE = 400
    private const val EDGE = 32

    /** As loud as the recordings, and without the silence around it. */
    fun levelled(samples: FloatArray): FloatArray {
      val peak = samples.maxOfOrNull(::abs) ?: 0f
      if (peak <= .01f) return FloatArray(0)
      val first = samples.indexOfFirst { abs(it) > peak * .02f }
      val last = samples.indexOfLast { abs(it) > peak * .02f }
      val kept = samples.copyOfRange(maxOf(0, first - RATE / 40), min(samples.size, last + RATE / 14 + 1))
      val edge = min(RATE / 100, kept.size / 2)
      return FloatArray(kept.size) { i ->
        kept[i] * .9f / peak * min(1f, min(i, kept.size - 1 - i).toFloat() / edge)
      }
    }

    fun wav(samples: FloatArray): ByteArray {
      val data = ByteBuffer.allocate(44 + samples.size * 2).order(ByteOrder.LITTLE_ENDIAN)
      data.put("RIFF".toByteArray()).putInt(36 + samples.size * 2).put("WAVEfmt ".toByteArray())
      data.putInt(16).putShort(1).putShort(1).putInt(RATE).putInt(RATE * 2).putShort(2).putShort(16)
      data.put("data".toByteArray()).putInt(samples.size * 2)
      for (sample in samples) data.putShort((sample.coerceIn(-1f, 1f) * 32767).toInt().toShort())
      return data.array()
    }
  }
}

/** Numbers that are normally distributed, the same ones each time and on every phone. */
private class Chance {
  private var state = 0x9E3779B97F4A7C15uL
  private var spare: Float? = null

  private fun uniform(): Float {
    state += 0x9E3779B97F4A7C15uL
    var z = state
    z = (z xor (z shr 30)) * 0xBF58476D1CE4E5B9uL
    z = (z xor (z shr 27)) * 0x94D049BB133111EBuL
    return (((z xor (z shr 31)) shr 40).toFloat() + .5f) / (1 shl 24)
  }

  fun next(): Float {
    spare?.let {
      spare = null
      return it
    }
    val radius = sqrt(-2 * ln(uniform()))
    val angle = 2 * PI.toFloat() * uniform()
    spare = radius * sin(angle)
    return radius * cos(angle)
  }
}
