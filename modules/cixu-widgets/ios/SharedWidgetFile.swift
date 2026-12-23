import Foundation

enum SharedWidgetFile {
    private static let group = "group.com.gaojunbo.cixu"

    // AltStore replaces the provisioning group on both bundles. Only accept
    // this app's own group, and use the system to check membership.
    static var url: URL? {
        let groups = Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? [String] ?? []
        for name in groups + [group] where name == group || name.hasPrefix(group + ".") {
            if let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: name) {
                return folder.appendingPathComponent("cixu-widgets-v1.json")
            }
        }
        return nil
    }
}
