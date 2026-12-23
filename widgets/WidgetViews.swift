import Foundation
import SwiftUI
import WidgetKit

// WidgetKit owns the glass, tint and contrast in clear or accented modes.
// Only supply a soft light source in full colour. Keep it removable for StandBy.
private struct GlassBackground: View {
    @Environment(\.widgetRenderingMode) private var mode
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        if mode == .fullColor {
            let dark = scheme == .dark
            let base = dark ? Color(red: 0.133, green: 0.180, blue: 0.243)
                            : Color(red: 0.945, green: 0.965, blue: 0.984)
            LinearGradient(colors: [.white.opacity(dark ? 0.10 : 0.85), .clear,
                                    .cyan.opacity(dark ? 0.12 : 0.08)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
                .background(base)
        } else {
            Color.clear
        }
    }
}

private extension View {
    @ViewBuilder
    func glassPage() -> some View {
        if #available(iOS 17.0, *) {
            self.containerBackground(for: .widget) { GlassBackground() }
        } else {
            self.padding(14).background(GlassBackground())
        }
    }
}

private func accent(for scheme: ColorScheme) -> Color {
    scheme == .dark ? Color(red: 0.541, green: 0.796, blue: 1)
                    : Color(red: 0.024, green: 0.357, blue: 0.761)
}

private struct SyncPrompt: View {
    let title: String
    let symbol: String
    let tint: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: symbol).font(.title2).foregroundStyle(tint).widgetAccentable()
            Spacer(minLength: 2)
            Text(title).font(.headline).lineLimit(1).minimumScaleFactor(0.65)
            Text("打开词序同步进度").font(.caption).foregroundStyle(.secondary).lineLimit(2)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

private struct StudyRing: View {
    let fraction: CGFloat
    let tint: Color
    let small: Bool

    var body: some View {
        let stroke = StrokeStyle(lineWidth: small ? 5 : 9, lineCap: .round)
        ZStack {
            Circle().stroke(tint.opacity(0.16), style: stroke)
            if fraction > 0 {
                Circle().trim(from: 0, to: min(1, fraction)).stroke(tint, style: stroke)
                    .rotationEffect(.degrees(-90))
            }
            if small {
                Image(systemName: fraction >= 1 ? "checkmark" : "book.closed.fill")
                    .font(.system(size: 15, weight: .semibold)).foregroundStyle(tint)
            }
        }
        .padding(stroke.lineWidth / 2)
        .aspectRatio(1, contentMode: .fit)
        .widgetAccentable()
    }
}

struct ProgressViewContent: View {
    let entry: CixuEntry
    @Environment(\.colorScheme) private var scheme
    @Environment(\.widgetFamily) private var family

    private func stat(_ label: String, _ count: Int) -> some View {
        HStack {
            Text(label).foregroundStyle(.secondary)
            Spacer(minLength: 2)
            Text("\(count)").fontWeight(.semibold).monospacedDigit()
        }
        .font(.subheadline).lineLimit(1).minimumScaleFactor(0.7)
    }

    var body: some View {
        let ink = accent(for: scheme)
        Group {
            if let day = entry.day {
                let left = day.learn + day.due
                let done = day.learned + day.reviewed
                let ratio = left == 0 ? CGFloat(1) : CGFloat(done) / CGFloat(left + done)
                let small = family == .systemSmall
                let total = VStack(alignment: small ? .leading : .center, spacing: 0) {
                    Text(left == 0 ? "今日已学" : "今日剩余")
                        .font(.caption.weight(.medium)).foregroundStyle(.secondary)
                    Text("\(left == 0 ? done : left)")
                        .font(.system(.largeTitle, design: .rounded, weight: .semibold))
                }.lineLimit(1).minimumScaleFactor(0.52)
                let ring = StudyRing(fraction: ratio, tint: ink, small: small)
                let list = VStack(spacing: small ? 3 : 8) {
                    stat("待学", day.learn)
                    stat("待复习", day.due)
                    if !small { stat("已练习", done) }
                }
                Group {
                    if small {
                        VStack(spacing: 3) {
                            HStack(spacing: 3) {
                                total
                                Spacer(minLength: 0)
                                ring.frame(width: 40, height: 40)
                            }
                            Spacer(minLength: 0)
                            list
                        }
                    } else {
                        HStack(spacing: 22) {
                            ring.overlay { total.padding(16) }
                            list
                        }
                    }
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("今天已练习 \(done) 次，待学 \(day.learn) 词，待复习 \(day.due) 词")
            } else {
                SyncPrompt(title: "今日进度", symbol: "book.fill", tint: ink)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .glassPage()
    }
}

struct WordViewContent: View {
    let entry: CixuEntry
    @Environment(\.colorScheme) private var scheme
    @Environment(\.widgetFamily) private var family

    var body: some View {
        let ink = accent(for: scheme)
        let large = family == .systemLarge
        let small = family == .systemSmall
        VStack(alignment: .leading, spacing: large ? 7 : 3) {
            if let word = entry.word {
                if !small {
                    Text(entry.sample ? "精选词汇" : "学过的词")
                        .font(.caption.weight(.semibold)).foregroundStyle(ink).widgetAccentable()
                }
                Text(verbatim: word.word)
                    .font(.system(large ? .largeTitle : (small ? .title2 : .title), design: .default, weight: .semibold))
                    .lineLimit(1).minimumScaleFactor(0.46).layoutPriority(2)
                if !word.phonetic.isEmpty {
                    Text(verbatim: word.phonetic)
                        .font(large ? .subheadline : .caption).foregroundStyle(.secondary)
                        .lineLimit(1).minimumScaleFactor(0.68)
                }
                Text(verbatim: word.meaning)
                    .font(large ? .body : .footnote)
                    .lineLimit(2).minimumScaleFactor(0.84).layoutPriority(1)
                if large && !word.example.isEmpty {
                    Text(verbatim: word.example)
                        .font(.subheadline).lineLimit(3).padding(.top, 5)
                }
            } else {
                SyncPrompt(title: "随身单词", symbol: "text.book.closed.fill", tint: ink)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .glassPage()
    }
}

private struct PracticeColumn: View {
    let name: String
    let today: Bool
    let count: Int
    let peak: Int
    let small: Bool
    let ink: Color

    var body: some View {
        let alpha: Double = count == 0 ? 0.18 : (today ? 1 : 0.55)
        let accessibilityDay = today ? "今天" : "星期" + name
        VStack(spacing: 4) {
            GeometryReader { proxy in
                let height = proxy.size.height * CGFloat(count) / CGFloat(peak)
                Capsule()
                    .fill(ink.opacity(alpha))
                    .frame(width: small ? 9 : 17, height: count == 0 ? 3 : max(7, height))
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
            }
            Text(today ? "今" : name)
                .font(.caption2.weight(today ? .bold : .regular))
                .lineLimit(1).minimumScaleFactor(0.7)
        }
        .widgetAccentable(today)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text("\(accessibilityDay)，\(count) 次练习"))
    }
}

struct WeekViewContent: View {
    let entry: CixuEntry
    @Environment(\.colorScheme) private var scheme
    @Environment(\.widgetFamily) private var family

    var body: some View {
        let ink = accent(for: scheme)
        let small = family == .systemSmall
        Group {
            if let day = entry.day {
                let values = Array((Array(repeating: 0, count: 7) + day.week).suffix(7))
                let peak = max(1, values.max() ?? 0)
                let total = values.reduce(0, +)
                let weekday = Calendar.current.component(.weekday, from: entry.date)
                VStack(spacing: 9) {
                    HStack(alignment: .firstTextBaseline, spacing: 3) {
                        Text("连续")
                        Text("\(day.streak)").font(.system(.title, design: .rounded, weight: .semibold))
                        Text("天")
                        Spacer(minLength: 0)
                        if !small {
                            Text("近 7 天 \(total) 次").font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    .font(.subheadline).lineLimit(1).minimumScaleFactor(0.65)
                    HStack(spacing: 0) {
                        ForEach(0..<7, id: \.self) { index in
                            let name = ["日","一","二","三","四","五","六"][(weekday + index) % 7]
                            PracticeColumn(name: name, today: index == 6, count: values[index],
                                           peak: peak, small: small, ink: ink)
                        }
                    }
                }
            } else {
                SyncPrompt(title: "七日足迹", symbol: "chart.bar.fill", tint: ink)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .glassPage()
    }
}
