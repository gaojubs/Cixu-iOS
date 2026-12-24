import ExpoModulesCore
import SwiftUI

// A row answers the finger at once and lets go softly. The plain style only dims
// its text a little, and after a quick tap that is over before anyone sees it.
struct RowStyle: ViewModifier, Record {
    static let name = "cixuRow"

    @Field var pressed: Color = .clear
    @Field var fill: Color = .clear // The card behind a row of a form.

    func body(content: Content) -> some View {
        content.modifier(PressedRow(fill: fill, pressed: pressed))
    }
}

// A small panel has its title right above the first card. The system leaves the
// room of a whole page there.
struct PanelMargin: ViewModifier, Record {
    static let name = "cixuPanelMargin"

    @Field var top: CGFloat = 0

    func body(content: Content) -> some View {
        if #available(iOS 17.0, *) {
            content.contentMargins(.top, top, for: .scrollContent)
        } else {
            content
        }
    }
}

// Rows are gone before they reach the bars above and below them. Half visible
// through the glass, they make it look as if everything lay in one heap. The
// bars of older systems have a background of their own.
struct EdgeFade: ViewModifier, Record {
    static let name = "cixuEdgeFade"

    @Field var top: CGFloat = 0 // The height of the fade below the upper bar.
    @Field var bottom: CGFloat = 0 // And above the lower one, if there is one.

    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content
                .contentMargins(.bottom, bottom > 0 ? bottom : nil, for: .scrollContent)
                .mask {
                    GeometryReader { page in
                        VStack(spacing: 0) {
                            Color.clear.frame(height: page.safeAreaInsets.top)
                            LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom)
                                .frame(height: top)
                            Color.black
                            LinearGradient(colors: [.black, .clear], startPoint: .top, endPoint: .bottom)
                                .frame(height: bottom)
                            Color.clear.frame(height: bottom > 0 ? page.safeAreaInsets.bottom : 0)
                        }
                        .ignoresSafeArea()
                    }
                }
        } else {
            content
        }
    }
}

// The same for a page of React Native. There is a picture behind it, so a strip
// in the colour of the page would be seen.
final class FadingView: ExpoView {
    var top: CGFloat = 0 { didSet { setNeedsLayout() } }
    var bottom: CGFloat = 0 { didSet { setNeedsLayout() } }
    private let shape = CAGradientLayer()

    override func layoutSubviews() {
        super.layoutSubviews()
        let height = max(bounds.height, 1)
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        shape.frame = bounds
        shape.locations = [0, min(1, top / height), max(0, 1 - bottom / height), 1].map { NSNumber(value: Double($0)) }
        shape.colors = [top > 0 ? UIColor.clear : .black, .black, .black, bottom > 0 ? .clear : .black].map(\.cgColor)
        layer.mask = shape
        CATransaction.commit()
    }
}

// A list takes the background from the row itself, not from inside a button
// style. It also reports no press at all for a quick tap, so light the row up
// from its action as well. That is seen before the app starts to build a panel.
private struct PressedRow: ViewModifier {
    let fill: Color
    let pressed: Color
    @State private var isHeld = false
    @State private var isTapped = false

    func body(content: Content) -> some View {
        let isLit = isHeld || isTapped
        content
            .buttonStyle(Style(isHeld: $isHeld, isTapped: $isTapped))
            .listRowBackground(
                fill.overlay(pressed.opacity(isLit ? 1 : 0))
                    .animation(isLit ? nil : .easeOut(duration: 0.3), value: isLit)
            )
    }

    private struct Style: PrimitiveButtonStyle {
        @Binding var isHeld: Bool
        @Binding var isTapped: Bool

        func makeBody(configuration: Configuration) -> some View {
            Button(role: configuration.role) {
                isTapped = true
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { isTapped = false }
                configuration.trigger()
            } label: {
                configuration.label
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .buttonStyle(Held(isHeld: $isHeld))
        }
    }

    private struct Held: ButtonStyle {
        @Binding var isHeld: Bool

        func makeBody(configuration: Configuration) -> some View {
            Dimmed(content: configuration.label)
                .onChange(of: configuration.isPressed) { isHeld = $0 }
        }
    }

    private struct Dimmed<Content: View>: View {
        let content: Content
        @Environment(\.isEnabled) private var isEnabled

        var body: some View {
            content.opacity(isEnabled ? 1 : 0.4)
        }
    }
}

// A row that opens in place, with the arrow of the rows around it. The system's
// own arrow is black and heavier, and it indents what it reveals.
struct RowDisclosure: ViewModifier, Record {
    static let name = "cixuDisclosure"

    @Field var pressed: Color = .clear
    @Field var fill: Color = .clear
    @Field var arrow: Color = .secondary
    @Field var still = false // Reduce Motion.

    func body(content: Content) -> some View {
        content.disclosureGroupStyle(Style(row: PressedRow(fill: fill, pressed: pressed), arrow: arrow, still: still))
    }

    private struct Style: DisclosureGroupStyle {
        let row: PressedRow
        let arrow: Color
        let still: Bool

        func makeBody(configuration: Configuration) -> some View {
            Button {
                withAnimation(still ? nil : .smooth(duration: 0.28)) { configuration.isExpanded.toggle() }
            } label: {
                HStack(spacing: 8) {
                    configuration.label
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Image(systemName: "chevron.right")
                        .font(.system(size: 13))
                        .foregroundStyle(arrow)
                        .rotationEffect(.degrees(configuration.isExpanded ? 90 : 0))
                        .accessibilityHidden(true)
                }
            }
            .modifier(row)
            .accessibilityValue(configuration.isExpanded ? "已展开" : "已收起")
            if configuration.isExpanded { configuration.content }
        }
    }
}
