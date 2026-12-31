// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "ShanghaiLayer",
    platforms: [
        .iOS(.v15),
        .macOS(.v11)
    ],
    products: [
        .library(
            name: "ShanghaiLayer",
            targets: ["ShanghaiLayer"]
        ),
        .library(
            name: "RimeBridge",
            targets: ["RimeBridge"]
        )
    ],
    targets: [
        .target(
            name: "ShanghaiLayer",
            dependencies: [],
            linkerSettings: [
                .linkedLibrary("sqlite3")
            ]
        ),
        .target(
            name: "RimeBridge",
            dependencies: ["ShanghaiLayer"]
        ),
        .testTarget(
            name: "ShanghaiLayerTests",
            dependencies: ["ShanghaiLayer", "RimeBridge"]
        )
    ]
)
