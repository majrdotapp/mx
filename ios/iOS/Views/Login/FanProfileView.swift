import SwiftUI

struct FanProfileView: View {
  @FocusState private var isEmailTextFieldFocused: Bool
  
  @State var email: String = ""
  @State var birthday: Date?
  @State var location: String = ""
  @State var isFormValid = false
  @State var isLoading = false
  
  var onUpdateFanProfile: @MainActor (Date?, String, String) async -> Void
  var onSkip: () -> Void
  
  func isEmailValid() -> Bool {
    let emailRegEx = "[A-Z0-9a-z._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,64}"

    let emailPred = NSPredicate(format: "SELF MATCHES %@", emailRegEx)
    return emailPred.evaluate(with: email)
  }
  
  func isBirthdayValid() -> Bool {
    birthday != nil
  }
  
  func isLocationValid() -> Bool {
    location.count >= 2
  }
  
  func validate() {
    isFormValid = isEmailValid() && isBirthdayValid() && isLocationValid()
  }
  
  var body: some View {
    VStack {
      Spacer()
      
      Text("Connect directly with artists")
        .multilineTextAlignment(.center)
        .font(.system(size: 36, weight: .regular))
        .foregroundColor(.white)
      
      VStack(spacing: 20) {
        TextField("", text: $email, prompt: Text("Email").foregroundColor(.white))
          .font(.system(size: 30, weight: .regular))
          .tint(.white)
          .foregroundColor(.white)
          .textContentType(.emailAddress)
          .keyboardType(.emailAddress)
          .focused($isEmailTextFieldFocused)
          .onAppear {
            isEmailTextFieldFocused = true
          }
          .onChange(of: email) { _ in
            validate()
          }
        
        DatePickerTextField(
          placeholder: "Birthday",
          pickerType: .wheels,
          date: $birthday
        ).onChange(of: birthday) { _ in
          validate()
        }
        
        TextField("City", text: $location, prompt: Text("City").foregroundColor(.white))
          .font(.system(size: 30, weight: .regular))
          .tint(.white)
          .foregroundColor(.white)
          .textContentType(.location)
          .textInputAutocapitalization(.words)
          .onChange(of: location) { _ in
            validate()
          }
      }.padding(.leading, 50)
      
      Button(action: {
        Task {
          self.isLoading = true
          await onUpdateFanProfile(
            birthday?.onlyDate,
            email,
            location
          )
          self.isLoading = false
        }
      }, label: {
        if isLoading {
          ProgressView()
        } else {
          Text("Finish")
        }
      })
      .buttonStyle(.accent)
      .padding(.top, 40)
      .padding(.horizontal)
      .disabled(isLoading || !isFormValid)
      
      Button("Skip") {
        Task {
          onSkip()
        }
      }
      .foregroundColor(.white)
      .font(.system(size: 14))
      .padding(.top, 10)
      
      Spacer()
    }
  }
}

// struct FanProfileView_Previews: PreviewProvider {
//    static var previews: some View {
//        FanProfile()
//    }
// }
