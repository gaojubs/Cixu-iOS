import ExpoModulesCore
import os

// Finds words by what they mean. 抠门 leads to "stingy", although no entry of the
// dictionary has these two characters. A small model turns what was typed into a
// row of numbers. The dictionary has such a row for each meaning and each entry,
// and the most similar ones are the closest in meaning. Nothing leaves the phone.
// scripts/build-meaning.py makes the model and the rows.
public final class CixuMeaningModule: Module {
    private let queue = DispatchQueue(label: "cixu.meaning", qos: .userInitiated)
    private let log = Logger(subsystem: "cixu", category: "meaning")
    private lazy var search: MeaningSearch? = {
        guard let folder = Bundle.main.url(forResource: "CixuMeaning", withExtension: "bundle") else { return nil }
        do { return try MeaningSearch(folder: folder) } catch {
            log.error("The search has to do without the model: \(error, privacy: .public)")
            return nil
        }
    }()

    public func definition() -> ModuleDefinition {
        Name("CixuMeaning")

        // The first use of a model takes a moment, so the search page asks early.
        AsyncFunction("prepare") { () -> Int in
            let start = Date()
            guard let search = self.search else { return 0 }
            let opened = Date()
            _ = try? search.nearest(to: "好", limit: 1, others: [])
            self.log.notice("Edition \(search.edition) opened in \(Int(opened.timeIntervalSince(start) * 1000)) ms, first search \(Int(Date().timeIntervalSince(opened) * 1000)) ms")
            return search.edition
        }.runOnQueue(queue)

        // Three numbers for each word: its rank in the dictionary, which of its
        // meanings fits best, and how well. First the closest words, then those
        // of the ranks in "others" that are not among them.
        AsyncFunction("nearest") { (text: String, limit: Int, others: [Int]) -> [Double] in
            try self.search?.nearest(to: text, limit: limit, others: others) ?? []
        }.runOnQueue(queue)
    }
}
