import Foundation
import SwiftUI

struct DatePickerTextField: UIViewRepresentable {
  public var placeholder: String
  public var pickerType: UIDatePickerStyle
    
  @Binding public var date: Date?

  private let textField = UITextField()
  private let datePicker = UIDatePicker()
    
  func makeCoordinator() -> DatePickerTextField.Coordinator {
    Coordinator(parent: self)
  }

  func makeUIView(context: UIViewRepresentableContext<DatePickerTextField>) -> UITextField {
    datePicker.datePickerMode = .date
    datePicker.preferredDatePickerStyle = pickerType
    datePicker.frame = CGRect(x: 0, y: 36 + 50, width: UIScreen.main.bounds.size.width, height: 292)
    datePicker.addTarget(context.coordinator, action: #selector(context.coordinator.dateValueChanged), for: .valueChanged)
        
    textField.inputView = datePicker
        
    let toolbar = UIToolbar(frame: CGRect(x: 0, y: 0, width: UIScreen.main.bounds.size.width, height: 44))
    let rightButton = UIBarButtonItem(barButtonSystemItem: .done, target: context.coordinator, action: #selector(context.coordinator.doneButtonTapped))
    let flexible = UIBarButtonItem(barButtonSystemItem: .flexibleSpace, target: self, action: nil)
    toolbar.setItems([flexible, rightButton], animated: true)
        
    textField.tintColor = .white
    textField.inputAccessoryView = toolbar
    textField.font = .systemFont(ofSize: 30)
    textField.textColor = UIColor(Color.white)
    textField.attributedPlaceholder = NSAttributedString(
      string: placeholder,
      attributes: [NSAttributedString.Key.foregroundColor: UIColor(Color.white)]
    )
      
    textField.setContentHuggingPriority(.required, for: .vertical)
        
    return textField
  }
    
  func updateUIView(_ uiView: UITextField, context: UIViewRepresentableContext<DatePickerTextField>) {
    if let selectedDate = date {
      let dataFormat = DateFormatter()
      dataFormat.dateFormat = "M/d/yyyy"
      uiView.text = dataFormat.string(from: selectedDate)
    }
  }
    
  class Coordinator: NSObject {
    private let parent: DatePickerTextField

    init(parent: DatePickerTextField) {
      self.parent = parent
    }
        
    @objc func dateValueChanged() {
      parent.date = parent.datePicker.date
    }
        
    @objc func doneButtonTapped() {
      if parent.date == nil {
        parent.date = parent.datePicker.date
      }

      parent.textField.resignFirstResponder()
    }
  }
}
