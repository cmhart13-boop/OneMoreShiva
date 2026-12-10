// swift-tools-version: 5.9
import PackageDescription
import AppleProductTypes
let package = Package(name: "ShivaIQ", platforms: [.iOS(.v17)], products: [
    .iOSApplication(name: "Shiva IQ", targets: ["ShivaIQ"], bundleIdentifier: "com.shivaiq.mobile", teamIdentifier: nil, displayVersion: "0.1", bundleVersion: "1", appIcon: .placeholder(icon: .star), accentColor: .presetColor(.blue), supportedDeviceFamilies: [.phone,.pad], supportedInterfaceOrientations: [.portrait,.landscapeLeft,.landscapeRight])
], targets: [.executableTarget(name: "ShivaIQ", path: "Sources")])
