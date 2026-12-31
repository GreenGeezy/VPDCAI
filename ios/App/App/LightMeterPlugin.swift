import AVFoundation
import Capacitor
import UIKit

/// The Capacitor screen, plus this app's own light meter.
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(LightMeterPlugin())
    }
}

/// Estimates lux from the back camera's own exposure settings while it looks at white paper.
/// iPhone gives apps no light sensor, so this is the only public way to measure. No picture is kept or shown.
@objc(LightMeterPlugin)
public class LightMeterPlugin: CAPPlugin, CAPBridgedPlugin, AVCaptureVideoDataOutputSampleBufferDelegate {
    public let identifier = "LightMeterPlugin"
    public let jsName = "LightMeter"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]

    // Reflected light: luminance = K * N^2 / (t * ISO), with the usual meter constant K = 12.5.
    // Light falling on matte white paper = pi * luminance / reflectance, about 0.9 for printer paper.
    private static let luxFactor = Double.pi * 12.5 / 0.9

    private let queue = DispatchQueue(label: "com.mastergrowbot.vpdcalculatorai.lightmeter")
    private var session: AVCaptureSession?
    private var camera: AVCaptureDevice?
    private var lastSent = Date.distantPast

    @objc func start(_ call: CAPPluginCall) {
        AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
            guard let self = self else { return }
            guard granted else {
                call.resolve(["ok": false, "reason": "denied"])
                return
            }
            self.queue.async {
                if self.begin() {
                    call.resolve(["ok": true])
                } else {
                    call.resolve(["ok": false, "reason": "unavailable"])
                }
            }
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        queue.async {
            self.end()
            call.resolve()
        }
    }

    private func begin() -> Bool {
        if session != nil { return true }
        guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
              let input = try? AVCaptureDeviceInput(device: device) else { return false }
        let output = AVCaptureVideoDataOutput()
        output.alwaysDiscardsLateVideoFrames = true
        output.setSampleBufferDelegate(self, queue: queue)
        let capture = AVCaptureSession()
        guard capture.canAddInput(input), capture.canAddOutput(output) else { return false }
        capture.beginConfiguration()
        if capture.canSetSessionPreset(.vga640x480) { capture.sessionPreset = .vga640x480 }
        capture.addInput(input)
        capture.addOutput(output)
        capture.commitConfiguration()
        if (try? device.lockForConfiguration()) != nil {
            if device.isExposureModeSupported(.continuousAutoExposure) { device.exposureMode = .continuousAutoExposure }
            device.setExposureTargetBias(0, completionHandler: nil)
            device.unlockForConfiguration()
        }
        camera = device
        session = capture
        capture.startRunning()
        return capture.isRunning
    }

    private func end() {
        session?.stopRunning()
        session = nil
        camera = nil
    }

    public func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        guard let device = camera, Date().timeIntervalSince(lastSent) >= 0.2 else { return }
        let seconds = CMTimeGetSeconds(device.exposureDuration)
        let iso = Double(device.iso)
        guard seconds > 0, iso > 0 else { return }
        lastSent = Date()
        let aperture = Double(device.lensAperture)
        // The offset is how far the picture still is from the exposure the camera wants, in stops.
        let correction = pow(2.0, Double(device.exposureTargetOffset))
        let lux = Self.luxFactor * aperture * aperture / (seconds * iso) * correction
        guard lux.isFinite else { return }
        notifyListeners("lux", data: ["lux": lux])
    }
}
