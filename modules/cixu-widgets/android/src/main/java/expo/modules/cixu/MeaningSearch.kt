package expo.modules.cixu

import android.content.res.AssetManager
import java.nio.ByteBuffer
import java.util.stream.IntStream
import kotlin.math.min
import kotlin.math.sqrt

/** The model, and a row of numbers for everything in the dictionary. */
internal class MeaningSearch(assets: AssetManager) {
  val edition: Int
  private val model = Models.open(assets, "Meaning.onnx")

  // 0 fills up, 1 is any other character, 2 begins and 3 ends the text.
  private val numbers = assets.open("cixu/characters.txt").use { it.readBytes().decodeToString() }
    .withIndex().associate { (i, character) -> character to i + 4 }
  private val width: Int
  private val count: Int
  private val share: Float
  private val laterMeaning: Float
  private val ranks: IntArray
  private val starts: IntArray
  private val links: IntArray
  private val costs: FloatArray
  private val rows: ByteArray
  private val lengths: FloatArray

  init {
    val file = Models.file(assets, "meaning.bin")
    val (kind, edition, places, count, words) = file.ints(5)
    val pairs = file.getInt()
    require(kind == 0x314D5843) { "This file has no meanings" } // "CXM1"
    this.edition = edition
    this.count = count
    width = places / 2
    share = file.getFloat()
    laterMeaning = file.getFloat()
    ranks = file.ints(words)
    starts = file.ints(words + 1)
    links = file.ints(pairs)
    costs = FloatArray(words) { file.getFloat() }
    rows = ByteArray(file.remaining()).also { file.get(it) }
    require(rows.size == (count + words) * width && starts[words] == pairs && links.all { it in 0 until count }) {
      "The file with the meanings is damaged"
    }
    // Two numbers of four bits share a byte. All rows are to have length 1.
    val squares = FloatArray(256) { low(it) * low(it) + high(it) * high(it) }
    lengths = FloatArray(count + words) { row ->
      var sum = 0f
      for (at in row * width until (row + 1) * width) sum += squares[rows[at].toInt() and 255]
      1 / sqrt(sum)
    }
  }

  /** The row of numbers for a text, of length 1. */
  private fun numbers(text: String): FloatArray? {
    // An emoji has two halves here, but it is one character.
    val row = text.lowercase().filterNot { it.isWhitespace() || it.isLowSurrogate() }.take(PLACES - 2).map { numbers[it] ?: 1 }
    // Nothing can be said about characters the model never met.
    if (row.none { it > 3 }) return null
    val input = intArrayOf(2, *row.toIntArray(), 3)
    val values = Models.run(model, "characters" to Models.tensor(input, 1, input.size.toLong())).getValue("meaning")
    var sum = 0f
    for (value in values) sum += value * value
    val length = sqrt(sum)
    check(values.size == width * 2 && length.isFinite() && length > 0) { "The model says nothing about $text" }
    return FloatArray(values.size) { values[it] / length }
  }

  /** How similar each row of the file is to the wanted one. */
  private fun similarities(wanted: FloatArray): FloatArray {
    // What each possible byte adds, for every place in a row.
    val parts = FloatArray(width * 256) {
      val place = it shr 8
      low(it and 255) * wanted[place * 2] + high(it and 255) * wanted[place * 2 + 1]
    }
    val result = FloatArray(lengths.size)
    val size = (result.size + GROUPS - 1) / GROUPS
    IntStream.range(0, GROUPS).parallel().forEach { group ->
      for (row in group * size until min(result.size, (group + 1) * size)) {
        val from = row * width
        var sum = 0f
        for (place in 0 until width) sum += parts[(place shl 8) + (rows[from + place].toInt() and 255)]
        result[row] = sum * lengths[row]
      }
    }
    return result
  }

  fun nearest(text: String, limit: Int, others: List<Int>): List<Double> {
    val wanted = numbers(text) ?: return emptyList()
    val similar = similarities(wanted)
    val values = FloatArray(ranks.size)
    val fitting = IntArray(ranks.size)
    for (word in ranks.indices) {
      var value = Float.NEGATIVE_INFINITY
      for (at in starts[word] until starts[word + 1]) {
        val place = at - starts[word]
        val fits = similar[links[at]] * share - min(place, 6) * laterMeaning
        if (fits > value) {
          value = fits
          fitting[word] = place
        }
      }
      values[word] = value + similar[count + word] * (1 - share) - costs[word]
    }
    // Sorting all words would take longer than finding them.
    var chosen = emptyList<Int>()
    val highest = values.max()
    for (step in floatArrayOf(.12f, .2f, .3f, .45f)) {
      chosen = values.indices.filter { values[it] > highest - step }
      if (chosen.size >= limit) break
    }
    val all = LinkedHashSet(chosen.sortedByDescending { values[it] }.take(limit.coerceAtLeast(0)))
    others.mapNotNullTo(all) { rank -> ranks.binarySearch(rank).takeIf { it >= 0 } }
    return all.flatMap { listOf(ranks[it].toDouble(), fitting[it].toDouble(), values[it].toDouble()) }
  }

  private companion object {
    const val PLACES = 18
    const val GROUPS = 4

    fun low(byte: Int) = (byte and 15) - 7.5f
    fun high(byte: Int) = (byte shr 4) - 7.5f
    fun ByteBuffer.ints(count: Int) = IntArray(count) { getInt() }
  }
}
