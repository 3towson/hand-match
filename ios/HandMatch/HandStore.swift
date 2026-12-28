import Foundation

/// The one hand the app remembers: its sizes, as the measuring page gave them (hand.json: summary and shape), without any picture. It stays on this
/// phone: not in the Files app, not in a backup.
enum HandStore {
    /// The folder the try-on page reads as scan/ (LocalSchemeHandler).
    static var dir: URL {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        var folder = support.appendingPathComponent("Hand", isDirectory: true)
        if !FileManager.default.fileExists(atPath: folder.path) {
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            var here = URLResourceValues()
            here.isExcludedFromBackup = true
            try? folder.setResourceValues(here)
        }
        return folder
    }

    private static var file: URL { dir.appendingPathComponent("hand.json") }

    /// Keeps the hand of a measured scan and deletes the pictures. fingers: their thickness was measured from the side.
    /// False when the scan has no hand to keep (no length or no width).
    static func keep(from scan: URL, fingers: Bool) -> Bool {
        guard let data = try? Data(contentsOf: scan.appendingPathComponent("hand.json")),
              var hand = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return false }
        hand["saved"] = Date().timeIntervalSince1970 * 1000      // as JavaScript counts
        hand["fingers"] = fingers
        guard let out = try? JSONSerialization.data(withJSONObject: hand), (try? out.write(to: file, options: .atomic)) != nil else { return false }
        clearPictures()
        return true
    }

    static func forget() {
        try? FileManager.default.removeItem(at: file)
        clearPictures()
    }

    /// Scans and finger recordings, and the lists the other app makes of them.
    static func clearPictures() {
        let documents = ScanStore.root.deletingLastPathComponent()
        for item in [ScanStore.root, ScanStore.sideRoot, documents.appendingPathComponent("people.json"), People.csv] {
            try? FileManager.default.removeItem(at: item)
        }
    }
}
