import UIKit
import SwiftUI

final class KeyboardViewController: UIInputViewController, UIInputViewAudioFeedback {
    private let viewModel = KeyboardViewModel()
    private var hostingController: UIHostingController<KeyboardRootView>?

    var enableInputClicksWhenVisible: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()

        viewModel.attach(proxy: textDocumentProxy)
        viewModel.showGlobeKey = needsInputModeSwitchKey

        let rootView = KeyboardRootView(vm: viewModel) { [weak self] in
            self?.advanceToNextInputMode()
        }
        let host = UIHostingController(rootView: rootView)
        host.view.translatesAutoresizingMaskIntoConstraints = false
        host.view.backgroundColor = .clear
        view.backgroundColor = .clear

        addChild(host)
        view.addSubview(host.view)
        NSLayoutConstraint.activate([
            host.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            host.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            host.view.topAnchor.constraint(equalTo: view.topAnchor),
            host.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            host.view.heightAnchor.constraint(equalToConstant: 288),
        ])
        host.didMove(toParent: self)
        hostingController = host
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        viewModel.attach(proxy: textDocumentProxy)
        viewModel.showGlobeKey = needsInputModeSwitchKey
    }
}
