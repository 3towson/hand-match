import SwiftUI

/// The colours of web/fit/app.css, for the screens that stand between its pages.
extension Color {
    static let violet = Color(red: 0.416, green: 0.271, blue: 0.918)      // --violet
    static let deep = Color(red: 0.333, green: 0.196, blue: 0.812)        // --deep
    static let ink = Color(red: 0.110, green: 0.090, blue: 0.188)         // --ink
    static let soft = Color(red: 0.373, green: 0.353, blue: 0.463)        // --soft
    static let wash = Color(red: 0.945, green: 0.929, blue: 1.000)        // --wash
    static let line = Color(red: 0.902, green: 0.886, blue: 0.957)        // --line
    static let sheet = Color(red: 0.969, green: 0.961, blue: 0.992)       // --paper: the ground of a page
    static let good = Color(red: 0.094, green: 0.702, blue: 0.518)        // --gooddot
    static let goodInk = Color(red: 0.043, green: 0.478, blue: 0.345)     // --good
    static let goodWash = Color(red: 0.886, green: 0.965, blue: 0.929)    // --goodbg
    static let warn = Color(red: 0.961, green: 0.573, blue: 0.141)        // --warndot
    static let warnInk = Color(red: 0.651, green: 0.322, blue: 0.000)     // --warn
    static let warnWash = Color(red: 1.000, green: 0.941, blue: 0.863)    // --warnbg
    static let mint = Color(red: 0.247, green: 0.890, blue: 0.675)        // over the camera: seen on any table
}

/// The one button a screen is about.
struct MainButton: ButtonStyle {
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.title3.bold())
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: 60)
            .background(Color.violet.opacity(enabled ? 1 : 0.35), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .shadow(color: Color.violet.opacity(enabled ? 0.33 : 0), radius: 12, y: 8)
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .opacity(configuration.isPressed ? 0.9 : 1)
    }
}

/// The way out of a screen, in its corner.
struct CloseButton: View {
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            Image(systemName: "xmark")
                .font(.subheadline.bold())
                .foregroundStyle(Color.soft)
                .frame(width: 38, height: 38)
                .background(.white, in: Circle())
                .shadow(color: Color.deep.opacity(0.14), radius: 5, y: 2)
                .contentShape(Circle().inset(by: -6))
        }
        .accessibilityLabel("ปิด")
    }
}

/// The hand of the app's first page (web/site/sample-hand.png, drawn from a made-up 3D hand), on its light ground. `over` is drawn on it, in a box that is
/// the picture's: 720 x 910, the middle fingertip at (272, 55), the wrist crease at y 773.
struct HandStage<Over: View>: View {
    var paper = false
    var width: CGFloat = 223
    var top: CGFloat = 52
    @ViewBuilder var over: Over

    private static var hand: UIImage { UIImage(named: "sample-hand.png") ?? UIImage() }

    var body: some View {
        RadialGradient(colors: [.white, Color(red: 0.902, green: 0.871, blue: 1)], center: UnitPoint(x: 0.5, y: 0.38), startRadius: 0, endRadius: 250)
            .overlay(alignment: .top) {
                if paper {
                    Rectangle().fill(.white)
                        .frame(width: width * 1.04, height: 600)
                        .overlay(alignment: .topLeading) { Text("A4").font(.caption.bold()).foregroundStyle(Color.soft.opacity(0.55)).padding(.leading, 10).padding(.top, 34) }
                        .shadow(color: Color.deep.opacity(0.2), radius: 11, y: 5)
                        .padding(.top, 26)
                }
            }
            .overlay(alignment: .top) {
                Image(uiImage: HandStage.hand)
                    .resizable()
                    .aspectRatio(720.0 / 910.0, contentMode: .fit)
                    .frame(width: width)
                    .shadow(color: Color.deep.opacity(0.3), radius: 9, y: 9)
                    .overlay { over }
                    .padding(.top, top)
                    .accessibilityHidden(true)
            }
            .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous))
    }
}

extension HandStage where Over == EmptyView {
    init(paper: Bool = false, width: CGFloat = 223, top: CGFloat = 52) { self.init(paper: paper, width: width, top: top) { EmptyView() } }
}

extension String {
    /// "ๆ" belongs to the word before it: never the first thing on a line.
    var unbroken: String { replacingOccurrences(of: " ๆ", with: "\u{00A0}ๆ") }
}
