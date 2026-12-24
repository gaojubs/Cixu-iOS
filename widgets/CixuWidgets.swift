import Foundation
import SwiftUI
import WidgetKit

struct StudyDay: Decodable {
    let day: String
    let goal, learned, reviewed, learn, due, streak: Int
    let week: [Int]
}

struct StudyWord: Decodable {
    let id, word, phonetic, meaning, example: String
}

private struct Snapshot: Decodable {
    let days: [StudyDay]
    let words: [StudyWord]
    let excluded: [String]
    let theme: String?

    static func read() -> Snapshot? {
        guard let url = SharedWidgetFile.url,
              let data = try? Data(contentsOf: url), data.count <= 65536 else { return nil }
        return try? JSONDecoder().decode(Snapshot.self, from: data)
    }
}

struct CixuEntry: TimelineEntry {
    let date: Date
    let day: StudyDay?
    let word: StudyWord?
    let sample: Bool
    let theme: WidgetTheme

    var wordURL: URL? {
        guard let word else { return URL(string: "cixu-community://widget/library") }
        var target = URLComponents()
        target.scheme = "cixu-community"
        target.host = "widget"
        target.path = "/word"
        target.queryItems = [URLQueryItem(name: "id", value: word.id)]
        return target.url
    }
}

private struct CixuProvider: TimelineProvider {
    var rotating = false
    private static let samples: [StudyWord] = {
        guard let url = Bundle.main.url(forResource: "CixuWidgetSamples", withExtension: "json"),
              let data = try? Data(contentsOf: url) else { return [] }
        return (try? JSONDecoder().decode([StudyWord].self, from: data)) ?? []
    }()

    func placeholder(in context: Context) -> CixuEntry {
        CixuEntry(date: Date(),
                  day: StudyDay(day: "", goal: 20, learned: 14, reviewed: 5, learn: 6, due: 3,
                                streak: 7, week: [9, 15, 8, 20, 24, 12, 19]),
                  word: Self.samples.first, sample: true, theme: .named(Snapshot.read()?.theme))
    }

    private func entry(_ date: Date, _ snapshot: Snapshot?) -> CixuEntry {
        let calendar = Calendar(identifier: .gregorian)
        let d = calendar.dateComponents([.year, .month, .day, .hour], from: date)
        let key = String(format: "%04d-%02d-%02d", d.year ?? 0, d.month ?? 0, d.day ?? 0)
        let day = snapshot?.days.first { $0.day == key }
        let ordinal = calendar.ordinality(of: .day, in: .era, for: date) ?? 0
        let phase = (d.hour ?? 0) / 6
        var pool = snapshot?.words ?? []
        let sample = pool.isEmpty
        if sample && rotating {
            let blocked = Set(snapshot?.excluded ?? [])
            pool = Self.samples.filter { !blocked.contains($0.id) }
        }
        let word = pool.isEmpty ? nil : pool[(ordinal * 4 + phase) % pool.count]
        return CixuEntry(date: date, day: day, word: word, sample: sample, theme: .named(snapshot?.theme))
    }

    func getSnapshot(in context: Context, completion: @escaping (CixuEntry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : entry(Date(), Snapshot.read()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<CixuEntry>) -> Void) {
        let now = Date()
        let snapshot = Snapshot.read()
        let calendar = Calendar(identifier: .gregorian)
        let midnight = calendar.startOfDay(for: now)
        var entries = [entry(now, snapshot)]
        // Work from local midnights. A time change can shorten or lengthen a day.
        for i in 0..<(rotating ? 2 : 8) {
            guard let date = calendar.date(byAdding: .day, value: i, to: midnight) else { continue }
            for hour in (rotating ? [0, 6, 12, 18] : [0]) {
                guard let next = calendar.date(bySettingHour: hour, minute: 0, second: 0, of: date),
                      next > now else { continue }
                entries.append(entry(next, snapshot))
            }
        }
        let refresh = calendar.date(byAdding: .day, value: 1, to: midnight) ?? now.addingTimeInterval(86400)
        completion(Timeline(entries: entries, policy: .after(refresh)))
    }
}

private struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "cn.cixu.today", provider: CixuProvider()) { entry in
            ProgressViewContent(entry: entry)
                .privacySensitive().widgetURL(URL(string: "cixu-community://widget/study"))
        }
        .configurationDisplayName("今日进度")
        .description("看看还剩多少新词和复习，轻点接着学。")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

private struct WordWidget: Widget {
    var body: some WidgetConfiguration {
        // Keep the original kind so an app update preserves placed widgets.
        StaticConfiguration(kind: "cn.cixu.scene", provider: CixuProvider(rotating: true)) { entry in
            WordViewContent(entry: entry).privacySensitive().widgetURL(entry.wordURL)
        }
        .configurationDisplayName("随身单词")
        .description("每六小时换一个词，轻点查看完整词条。")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

private struct WeekWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "cn.cixu.week", provider: CixuProvider()) { entry in
            WeekViewContent(entry: entry)
                .privacySensitive().widgetURL(URL(string: "cixu-community://widget/stats"))
        }
        .configurationDisplayName("七日足迹")
        .description("回看近七天的练习次数和连续学习天数。")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main
struct CixuWidgets: WidgetBundle {
    var body: some Widget {
        TodayWidget()
        WordWidget()
        WeekWidget()
    }
}
