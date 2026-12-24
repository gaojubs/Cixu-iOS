import CoreML
import Foundation

/// The model, and a row of numbers for everything in the dictionary.
final class MeaningSearch {
    private struct Damaged: Error {}
    private static let places = 18

    let edition: Int
    private let model: MLModel
    private let numbers: [Character: Int32]
    private let file: Data
    private let width: Int
    private let share: Float
    private let laterMeaning: Float
    private let meanings: Range<Int>
    private let entries: Range<Int>
    private let ranks: [Int32]
    private let starts: [Int32]
    private let links: [Int32]
    private let costs: [Float]
    private let lengths: [Float]

    init(folder: URL) throws {
        let options = MLModelConfiguration()
        // A few characters take the processor about a millisecond. Waking the
        // neural engine for them would take longer.
        options.computeUnits = .cpuOnly
        model = try MLModel(contentsOf: folder.appendingPathComponent("Meaning.mlmodelc"), configuration: options)
        // 0 fills up, 1 is any other character, 2 begins and 3 ends the text.
        var numbers: [Character: Int32] = [:]
        let list = try String(contentsOf: folder.appendingPathComponent("characters.txt"), encoding: .utf8)
        for (i, character) in list.enumerated() { numbers[character] = Int32(i + 4) }
        self.numbers = numbers

        let file = try Data(contentsOf: folder.appendingPathComponent("meaning.bin"), options: .alwaysMapped)
        var at = 0
        func read<T>(_ type: T.Type, _ count: Int) throws -> [T] {
            let size = count * MemoryLayout<T>.stride
            guard count >= 0, at + size <= file.count else { throw Damaged() }
            defer { at += size }
            return [T](unsafeUninitializedCapacity: count) { buffer, used in
                file.copyBytes(to: UnsafeMutableRawBufferPointer(buffer), from: at..<at + size)
                used = count
            }
        }
        let head = try read(Int32.self, 6).map(Int.init)
        guard head[0] == 0x314D_5843 else { throw Damaged() } // "CXM1"
        let (count, words, pairs) = (head[3], head[4], head[5])
        edition = head[1]
        width = head[2] / 2
        let weights = try read(Float.self, 2)
        (share, laterMeaning) = (weights[0], weights[1])
        ranks = try read(Int32.self, words)
        starts = try read(Int32.self, words + 1)
        links = try read(Int32.self, pairs)
        costs = try read(Float.self, words)
        meanings = at..<at + count * width
        entries = meanings.upperBound..<meanings.upperBound + words * width
        guard entries.upperBound == file.count, Int(starts[words]) == pairs,
              links.allSatisfy({ $0 >= 0 && $0 < count }) else { throw Damaged() }
        // Two numbers of four bits share a byte. All rows are to have length 1.
        let squares = (0..<256).map { byte -> Float in
            let (low, high) = (Float(byte & 15) - 7.5, Float(byte >> 4) - 7.5)
            return low * low + high * high
        }
        let width = width
        lengths = file.withUnsafeBytes { bytes in
            (0..<count + words).map { row in
                let from = at + row * width
                return 1 / (from..<from + width).reduce(Float(0)) { $0 + squares[Int(bytes[$1])] }.squareRoot()
            }
        }
        self.file = file
    }

    /// The row of numbers for a text, of length 1.
    private func numbers(for text: String) throws -> [Float]? {
        let input = try MLMultiArray(shape: [1, NSNumber(value: Self.places)], dataType: .int32)
        var row: [Int32] = [2]
        for character in text.lowercased() where !character.isWhitespace && row.count < Self.places - 1 {
            row.append(numbers[character] ?? 1)
        }
        // Nothing can be said about characters the model never met.
        guard row.contains(where: { $0 > 3 }) else { return nil }
        row.append(3)
        for i in 0..<Self.places { input[i] = NSNumber(value: i < row.count ? row[i] : 0) }
        let result = try model.prediction(from: MLDictionaryFeatureProvider(dictionary: ["characters": input]))
        guard let output = result.featureValue(for: "meaning")?.multiArrayValue, output.count == width * 2 else { throw Damaged() }
        let values = (0..<output.count).map { output[$0].floatValue }
        let length = values.reduce(0) { $0 + $1 * $1 }.squareRoot()
        guard length.isFinite, length > 0 else { throw Damaged() }
        return values.map { $0 / length }
    }

    /// How similar each row of the file is to the wanted one.
    private func similarities(to wanted: [Float]) -> [Float] {
        // What each possible byte adds, for every place in a row.
        var parts = [Float](repeating: 0, count: width * 256)
        for place in 0..<width {
            for byte in 0..<256 {
                parts[place * 256 + byte] = (Float(byte & 15) - 7.5) * wanted[place * 2] + (Float(byte >> 4) - 7.5) * wanted[place * 2 + 1]
            }
        }
        let rows = lengths.count, groups = 4, size = (rows + groups - 1) / groups, width = width, first = meanings.lowerBound
        return [Float](unsafeUninitializedCapacity: rows) { result, used in
            let result = result
            file.withUnsafeBytes { bytes in
                parts.withUnsafeBufferPointer { parts in
                    lengths.withUnsafeBufferPointer { lengths in
                        DispatchQueue.concurrentPerform(iterations: groups) { group in
                            for row in min(rows, group * size)..<min(rows, (group + 1) * size) {
                                let from = first + row * width
                                var sum: Float = 0
                                for place in 0..<width { sum += parts[place &* 256 &+ Int(bytes[from &+ place])] }
                                result[row] = sum * lengths[row]
                            }
                        }
                    }
                }
            }
            used = rows
        }
    }

    func nearest(to text: String, limit: Int, others: [Int]) throws -> [Double] {
        guard let wanted = try numbers(for: text) else { return [] }
        let similar = similarities(to: wanted), count = meanings.count / width
        var best = [(value: Float, meaning: Int)](repeating: (0, 0), count: ranks.count)
        for word in ranks.indices {
            var value = -Float.infinity, meaning = 0
            for (place, link) in links[Int(starts[word])..<Int(starts[word + 1])].enumerated() {
                let fits = similar[Int(link)] * share - Float(min(place, 6)) * laterMeaning
                if fits > value { (value, meaning) = (fits, place) }
            }
            best[word] = (value + similar[count + word] * (1 - share) - costs[word], meaning)
        }
        // Sorting all words would take longer than finding them.
        var level: Float = 0.2, chosen: [Int] = []
        let highest = best.reduce(-Float.infinity) { max($0, $1.value) }
        for step in [Float(0.12), 0.2, 0.3, 0.45] {
            level = highest - step
            chosen = best.indices.filter { best[$0].value > level }
            if chosen.count >= limit { break }
        }
        chosen = Array(chosen.sorted { best[$0].value > best[$1].value }.prefix(max(0, limit)))
        var known = Set(chosen)
        for rank in others {
            var (low, high) = (0, ranks.count)
            while low < high {
                let middle = (low + high) / 2
                if Int(ranks[middle]) < rank { low = middle + 1 } else { high = middle }
            }
            if low < ranks.count, Int(ranks[low]) == rank, known.insert(low).inserted { chosen.append(low) }
        }
        return chosen.flatMap { [Double(ranks[$0]), Double(best[$0].meaning), Double(best[$0].value)] }
    }
}
