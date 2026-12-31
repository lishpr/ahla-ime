import SwiftUI

@main
struct ShanghaiIMEApp: App {
    @StateObject private var deployer = DeployManager()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(deployer)
                .task {
                    await deployer.bootstrap()
                }
        }
    }
}
