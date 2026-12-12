import PhoneNumberKit
import SwiftUI

struct PhoneNumberField: UIViewRepresentable {
  @Binding var text: String

  func makeUIView(context: Context) -> PhoneNumberTextField {
    let view = PhoneNumberTextField()

    view.font = .systemFont(ofSize: 34, weight: .bold)
    view.text = text
    view.withFlag = true
    view.textContentType = .telephoneNumber
    view.textColor = UIColor(Color.white)
    view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    view.setContentHuggingPriority(.required, for: .vertical)
    view.becomeFirstResponder()
    view.addTarget(context.coordinator, action: #selector(Coordinator.onTextUpdate), for: .editingChanged)

    return view
  }

  func updateUIView(_ uiView: PhoneNumberTextField, context: Context) {
    // intentionally empty
  }

  func makeCoordinator() -> Coordinator {
    Coordinator(self)
  }

  class Coordinator: NSObject, UITextFieldDelegate {
    var control: PhoneNumberField

    init(_ control: PhoneNumberField) {
      self.control = control
    }

    @objc func onTextUpdate(textField: UITextField) {
      control.text = textField.text!
    }
  }
}
