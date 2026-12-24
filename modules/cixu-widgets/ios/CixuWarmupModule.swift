import ExpoModulesCore
import ExpoUI
import UIKit

// SwiftUI builds a tab, and UIKit its keyboard, the first time each is used.
// That holds the main thread while a finger is waiting for an answer. Do the
// same work once, in short steps, while the home page is idle. The app decides
// when; these functions never change the selected tab or show a keyboard.
public final class CixuWarmupModule: Module {
    private static var window: UIWindow? {
        guard UIApplication.shared.applicationState == .active else { return nil }
        return UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.keyWindow }.first
    }

    private static func tabs(in controller: UIViewController?) -> UITabBarController? {
        guard let controller else { return nil }
        if let tabs = controller as? UITabBarController { return tabs }
        for child in controller.children {
            if let tabs = tabs(in: child) { return tabs }
        }
        return nil
    }

    private static func isEditing(_ view: UIView) -> Bool {
        view.isFirstResponder || view.subviews.contains(where: isEditing)
    }

    public func definition() -> ModuleDefinition {
        Name("CixuWarmup")

        OnCreate {
            SmoothAnimations.enable()
            ViewModifierRegistry.register(SearchDrawer.name) { params, appContext, send in
                try SearchDrawer(from: params, appContext: appContext, send: send)
            }
            ViewModifierRegistry.register(RowStyle.name) { params, appContext, _ in
                try RowStyle(from: params, appContext: appContext)
            }
            ViewModifierRegistry.register(EdgeFade.name) { params, appContext, _ in
                try EdgeFade(from: params, appContext: appContext)
            }
            ViewModifierRegistry.register(PanelMargin.name) { params, appContext, _ in
                try PanelMargin(from: params, appContext: appContext)
            }
            ViewModifierRegistry.register(RowDisclosure.name) { params, appContext, _ in
                try RowDisclosure(from: params, appContext: appContext)
            }
        }

        // Versions up to 2.16 could change the icon on the home screen. Only the
        // app's own one is left, so take it back once.
        OnAppBecomesActive {
            if UIApplication.shared.alternateIconName != nil {
                UIApplication.shared.setAlternateIconName(nil)
            }
        }

        View(FadingView.self) {
            Prop("top") { (view: FadingView, value: Double) in view.top = value }
            Prop("bottom") { (view: FadingView, value: Double) in view.bottom = value }
        }

        AsyncFunction("prepareTab") { (index: Int, promise: Promise) in
            guard let tabs = Self.tabs(in: Self.window?.rootViewController),
                  tabs.view.window != nil, tabs.presentedViewController == nil,
                  tabs.children.indices.contains(index) else {
                promise.resolve(false)
                return
            }
            let page = tabs.children[index]
            guard !page.isViewLoaded, tabs.selectedViewController !== page, let view = page.view else {
                promise.resolve(true)
                return
            }
            // A hosting view builds its content once it appears in a window. Let it
            // appear behind the opaque current page, where nobody can see or tap it.
            view.frame = tabs.view.bounds
            view.accessibilityElementsHidden = true
            page.beginAppearanceTransition(true, animated: false)
            tabs.view.insertSubview(view, at: 0)
            page.endAppearanceTransition()
            view.layoutIfNeeded()
            // Leave it for a few frames so that its layers are drawn as well. If
            // the person selects this tab meanwhile, UIKit has moved the view.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.06) {
                if view.superview === tabs.view, tabs.selectedViewController !== page {
                    page.beginAppearanceTransition(false, animated: false)
                    view.removeFromSuperview()
                    page.endAppearanceTransition()
                }
                view.accessibilityElementsHidden = false
                promise.resolve(true)
            }
        }.runOnQueue(.main)

        AsyncFunction("prepareKeyboard") { () -> Bool in
            // Never take the focus away from VoiceOver or from a field in use.
            guard let window = Self.window, !UIAccessibility.isVoiceOverRunning,
                  window.rootViewController?.presentedViewController == nil,
                  !Self.isEditing(window) else { return false }
            let field = UITextField(frame: CGRect(x: 0, y: -90, width: 60, height: 30))
            field.accessibilityElementsHidden = true
            window.addSubview(field)
            UIView.performWithoutAnimation {
                field.becomeFirstResponder()
                field.resignFirstResponder()
            }
            field.removeFromSuperview()
            return true
        }.runOnQueue(.main)
    }
}

// React Native moves its animations with a display link that names no frame rate.
// A ProMotion screen then falls to 60 frames as soon as the finger is lifted, in
// the middle of a movement. Ask for the full rate while something moves. Without
// the expected parts of React Native nothing is changed.
private enum SmoothAnimations {
    private static var enabled = false

    static func enable() {
        let start = NSSelectorFromString("startAnimationLoopIfNeeded")
        guard !enabled, let manager = NSClassFromString("RCTNativeAnimatedNodesManager"),
              let method = class_getInstanceMethod(manager, start),
              let variable = class_getInstanceVariable(manager, "_displayLink") else { return }
        enabled = true
        typealias Start = @convention(c) (AnyObject, Selector) -> Void
        let original = unsafeBitCast(method_getImplementation(method), to: Start.self)
        let faster: @convention(block) (AnyObject) -> Void = { object in
            original(object, start)
            guard let link = object_getIvar(object, variable) as? CADisplayLink,
                  link.preferredFrameRateRange.maximum != 120 else { return }
            link.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
        }
        method_setImplementation(method, imp_implementationWithBlock(faster))
    }
}
