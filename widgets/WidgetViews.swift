import Foundation
import SwiftUI
import WidgetKit

// The colours of the wallpaper that was chosen in the app, by day and at night.
// They are those of src/appearance.js, and tests/widgets.cjs compares the two.
struct WidgetTheme {
    let base, accent: (day: UInt32, night: UInt32)

    static let ice = WidgetTheme(base: (0xebf4fc, 0x1c2937), accent: (0x0058ba, 0x8bceff))
    private static let all: [String: WidgetTheme] = [
        "ice": ice,
        "tide": WidgetTheme(base: (0xeaf5f1, 0x192c26), accent: (0x006b4a, 0x7edcb6)),
        "dawn": WidgetTheme(base: (0xfaf0ee, 0x322321), accent: (0xad2529, 0xffada5)),
        "frost": WidgetTheme(base: (0xeff2fc, 0x222736), accent: (0x3551bb, 0xafc4ff)),
        "iris": WidgetTheme(base: (0xf4f0fa, 0x2b2433), accent: (0x7339bd, 0xd5b4ff)),
    ]

    // Versions before this one always wrote "glass".
    static func named(_ name: String?) -> WidgetTheme { name.flatMap { all[$0] } ?? ice }

    private static func color(_ pair: (day: UInt32, night: UInt32), _ scheme: ColorScheme) -> Color {
        let hex = scheme == .dark ? pair.night : pair.day
        return Color(red: Double(hex >> 16) / 255, green: Double(hex >> 8 & 0xff) / 255, blue: Double(hex & 0xff) / 255)
    }
    func base(_ scheme: ColorScheme) -> Color { Self.color(base, scheme) }
    func accent(_ scheme: ColorScheme) -> Color { Self.color(accent, scheme) }
}

// WidgetKit owns the glass, tint and contrast in clear or accented modes.
// Only supply a soft light source in full colour. Keep it removable for StandBy.
private struct GlassBackground: View {
    let theme: WidgetTheme
    @Environment(\.widgetRenderingMode) private var mode
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        if mode == .fullColor {
            let dark = scheme == .dark
            LinearGradient(colors: [.white.opacity(dark ? 0.10 : 0.85), .clear,
                                    theme.accent(scheme).opacity(dark ? 0.16 : 0.12)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
                .background(theme.base(scheme))
        } else {
            Color.clear
        }
    }
}

private extension View {
    @ViewBuilder
    func glassPage(_ theme: WidgetTheme) -> some View {
        if #available(iOS 17.0, *) {
            self.containerBackground(for: .widget) { GlassBackground(theme: theme) }
        } else {
            self.padding(14).background(GlassBackground(theme: theme))
        }
    }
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
        let ink = entry.theme.accent(scheme)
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
        .glassPage(entry.theme)
    }
}

struct WordViewContent: View {
    let entry: CixuEntry
    @Environment(\.colorScheme) private var scheme
    @Environment(\.widgetFamily) private var family

    var body: some View {
        let ink = entry.theme.accent(scheme)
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
        .glassPage(entry.theme)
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
        let ink = entry.theme.accent(scheme)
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
        .glassPage(entry.theme)
    }
}
