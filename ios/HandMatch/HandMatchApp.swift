import SwiftUI

/// Hand Match, the app for everyone: try mice with a 3D hand of one's own size. Hand Match Dev (HandMeasure/HandMeasureApp.swift) is the
/// app it grew out of, for measuring tests; both are built from the same scanner and the same calculations.
@main
struct HandMatchApp: App {
    init() {
        // The scanner files a finger recording under the name of the hand it belongs to. Here there is one hand and nobody is asked for a name.
        UserDefaults.standard.set("me", forKey: "person")
        HandStore.clearPictures()                   // what a measurement that was broken off left behind
    }

    var body: some Scene {
        WindowGroup {
            TryOnView()
        }
    }
}

extension Color {
    static let violet = Color(red: 0.416, green: 0.271, blue: 0.918)      // --violet of web/fit/app.css
}
