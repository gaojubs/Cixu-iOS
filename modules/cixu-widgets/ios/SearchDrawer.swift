import ExpoModulesCore
import SwiftUI

// The search field of the library. SwiftUI collapses an automatic drawer every
// time its tab comes back, so the field was only there on the first visit.
struct SearchDrawer: ViewModifier, Record {
    static let name = "cixuSearchDrawer"

    @Field var prompt = ""
    @Field var cleared = 0 // Every new value empties the field.
    var send: EventDispatcher?

    init() {}

    init(from params: Dict, appContext: AppContext, send: EventDispatcher) throws {
        try self = .init(from: params, appContext: appContext)
        self.send = send
    }

    func body(content: Content) -> some View {
        SearchDrawerView(prompt: prompt, cleared: cleared, send: send) { content }
    }
}

private struct SearchDrawerView<Content: View>: View {
    let prompt: String
    let cleared: Int
    let send: EventDispatcher?
    @ViewBuilder let content: () -> Content
    @State private var query = ""

    var body: some View {
        content()
            .searchable(text: Binding(get: { query }, set: { value in
                guard value != query else { return }
                query = value
                send?([SearchDrawer.name: ["text": value]])
            }), placement: .navigationBarDrawer(displayMode: .always), prompt: Text(prompt))
            .onChange(of: cleared) { _ in query = "" }
    }
}
