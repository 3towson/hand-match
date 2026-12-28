import ARKit
import AVFoundation

/// The light of the camera picture. Two things are looked after:
///
/// **Lamps that flicker.** A lamp on 50 Hz mains gets darker 100 times a second. An exposure of any other length than a whole
/// number of those beats catches more light in one picture than in the next, and since the sensor reads its rows one after the
/// other, bands run through the picture (a classroom with many lamps, 2026-12-26: this app, Apple's camera app and another phone
/// alike). So the exposure is held at one beat, 1/100 s, and only the ISO follows the light. Where that is not enough light, or
/// far too much (daylight, which does not flicker), the camera's own exposure stays. Not tried under a flickering lamp yet.
///
/// **A palm that comes out too dark** (from version 24.2). The camera exposes for the whole picture, and a white table fills most of
/// it: on the owner's desk (2026-12-28) it gave 5-6 times the light of the palm, which lies in the phone's own shadow, so the camera
/// turned the light down and the palm never got bright enough to start, at ISO 34-72. So the picture is made as much brighter than
/// the camera would have it as the palm needs (`lift`), never darker. The table may turn plain white: only the hand is measured.
///
/// ARKit hands out its camera for this from iOS 16 on, on phones with an ultra-wide camera.
final class SteadyLight {
    static let key = "steadyLight"                         // switch on the home screen, for the flicker only
    static var on: Bool { UserDefaults.standard.object(forKey: key) as? Bool ?? true }

    /// What the palm should read: 0-255 in the camera's own picture, not in the saved JPEG (see `stops`). No more than the wrist crease
    /// needs: the whiter the table around it, the narrower the hand comes out (12 scans put on a white table: width -0.57 mm at 130,
    /// -0.64 at 140, -0.76 at 161; the crease in as many frames from 140 on).
    static let palmGoal = 140.0
    private static let maxLift: Float = 2                  // EV, four times the light
    private static let beat = 0.01                         // seconds
    private static let maxISO: Float = 1600                // above it the picture is too grainy for the wrist crease
    private var last: TimeInterval = 0
    private var before: Float = 0                          // how far off the brightness was when it was last corrected (EV)
    private var worse = 0
    private var given = false                              // up: holding 1/100 s made it worse, so the camera decides again

    private(set) var lift: Float = 0                       // how much brighter than the camera's own choice (EV)
    /// The palm is still too dark and the picture is being made brighter: wait with keeping frames. Never longer than `patience`.
    private(set) var brightening = false
    private static let patience: TimeInterval = 4
    private var darkSince: TimeInterval?
    private var palmSeen: TimeInterval = 0
    private var changed: TimeInterval = 0                  // when the light was last changed: a palm seen before that says nothing

    /// Call it with every frame looked at. palm: its brightness and the time of the picture it was read from, nil without a hand
    /// (or where the palm is not looked at). saving: frames are being kept, so the light is only changed when it is far off.
    func look(at t: TimeInterval, palm: (light: Double, at: TimeInterval)? = nil, saving: Bool) {
        guard t - last >= 0.4, let camera = ARWorldTrackingConfiguration.configurableCaptureDeviceForPrimaryCamera else { return }
        last = t
        let hold = SteadyLight.on && !given && camera.isExposureModeSupported(.custom)
        let held = camera.exposureMode == .custom, seconds = CMTimeGetSeconds(camera.exposureDuration)
        // How much brighter the picture is now than the camera would have it. Its offset counts from the target with the bias.
        let now = camera.exposureTargetOffset + camera.exposureTargetBias
        guard seconds > 0, seconds.isFinite, now.isFinite else { return }

        if let palm = palm, palm.light > 1 {
            palmSeen = t
            if palm.at > changed + (held ? 0.3 : 1) {      // the camera's own exposure takes its time to follow
                let need = SteadyLight.stops(from: palm.light, to: SteadyLight.palmGoal)
                lift = min(SteadyLight.maxLift, max(0, now + need))
                if need > 0.5 {
                    let since = darkSince ?? t
                    darkSince = since
                    brightening = lift - now > 0.25 && t - since < SteadyLight.patience
                } else {
                    darkSince = nil
                    brightening = false
                }
            }
        } else if t - palmSeen > 3 {                       // no hand: a bright picture could be what hides it
            lift = 0
            darkSince = nil
            brightening = false
        }

        let change = lift - now, slack: Float = saving && !brightening ? 0.7 : 0.25
        if held && abs(change) < slack { worse = 0; return }
        if hold && (held || !saving || brightening) {
            if held {
                worse = abs(change) > abs(before) + 0.3 && change * before > 0 ? worse + 1 : 0
                before = change
                if worse >= 3 { given = true; leave(camera, at: t); return }
            }
            let format = camera.activeFormat, needed = camera.iso * Float(seconds / SteadyLight.beat) * powf(2, change)
            let duration = CMTime(seconds: SteadyLight.beat, preferredTimescale: 1_000_000)
            if needed >= format.minISO * 0.7, needed <= min(format.maxISO, SteadyLight.maxISO),
               CMTimeCompare(duration, format.minExposureDuration) >= 0, CMTimeCompare(duration, format.maxExposureDuration) <= 0 {
                guard (try? camera.lockForConfiguration()) != nil else { return }
                // Apple says what the bias does to the camera's own exposure, not what it does to one that is set: none is left here
                if camera.exposureTargetBias != 0 { camera.setExposureTargetBias(0, completionHandler: nil) }
                camera.setExposureModeCustom(duration: duration, iso: min(format.maxISO, max(format.minISO, needed)), completionHandler: nil)
                camera.unlockForConfiguration()
                changed = t
                return
            }
        }
        if held || abs(lift - camera.exposureTargetBias) >= slack || (lift == 0 && camera.exposureTargetBias != 0) { leave(camera, at: t) }
    }

    /// Leaving the camera screen: the camera decides again, for the whole picture.
    func stop() {
        given = false
        worse = 0
        before = 0
        lift = 0
        brightening = false
        darkSince = nil
        if let camera = ARWorldTrackingConfiguration.configurableCaptureDeviceForPrimaryCamera,
           camera.exposureMode == .custom || camera.exposureTargetBias != 0 { leave(camera, at: changed) }
    }

    /// The camera's own exposure, `lift` brighter than it would choose.
    private func leave(_ camera: AVCaptureDevice, at t: TimeInterval) {
        guard camera.isExposureModeSupported(.continuousAutoExposure), (try? camera.lockForConfiguration()) != nil else { return }
        if camera.exposureMode != .continuousAutoExposure { camera.exposureMode = .continuousAutoExposure }
        let bias = min(camera.maxExposureTargetBias, max(camera.minExposureTargetBias, lift))
        if camera.exposureTargetBias != bias { camera.setExposureTargetBias(bias, completionHandler: nil) }
        camera.unlockForConfiguration()
        changed = t
    }

    /// How much more light (EV) takes a brightness to another one. The camera's picture is stored with video's curve, close to a power
    /// of 1.96: a palm the app read as 150 stands in the JPEG (sRGB) as 160, on every scan of 2026-12-28.
    static func stops(from a: Double, to b: Double) -> Float { Float(1.96 * log2(b / a)) }
}
