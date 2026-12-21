// swift-tools-version: 6.0

// Swift Argument Parser CLIs whose help output is captured as test fixtures.
// Run ./capture.sh to rebuild them and regenerate the fixtures.

import PackageDescription

let package = Package(
    name: "swift-argument-parser-fixtures",
    dependencies: [
        // Pinned to a commit after 1.8.2 for `helpBanner` support
        .package(
            url: "https://github.com/apple/swift-argument-parser.git",
            revision: "56a2bc5f22e05cce8d3dfddda6112bd7aca01141")
    ],
    targets: [
        .executableTarget(
            name: "aphex",
            dependencies: [.product(name: "ArgumentParser", package: "swift-argument-parser")]
        ),
        .executableTarget(
            name: "kitchen-sink",
            dependencies: [.product(name: "ArgumentParser", package: "swift-argument-parser")]
        ),
        .executableTarget(
            name: "test-cli",
            dependencies: [.product(name: "ArgumentParser", package: "swift-argument-parser")]
        ),
    ]
)
