import NavigationStack
import SwiftUI

struct PhoneNumberView: View {
  @ObservedObject var vm: LoginView.ViewModel
  
  var loading: some View {
    ProgressView()
  }
  
  var body: some View {
    VStack {
      Spacer()
      
      Text("My number is")
        .font(.system(size: 36, weight: .regular))
        .foregroundColor(.white)
      PhoneNumberField(text: $vm.phoneNumberText)
        .tint(.white)
        .font(.system(size: 48, weight: .regular))
        .foregroundColor(.white)
        .textContentType(.telephoneNumber)
        .keyboardType(.phonePad)
        .multilineTextAlignment(.center)
        .onChange(of: vm.phoneNumberText) { _ in
          vm.validatePhoneNumber()
        }
      
      Button(action: {
        Task {
          await vm.handleSendCode()
        }
      }, label: {
        if vm.isLoading {
          ProgressView()
        } else {
          Text("Next")
        }
      })
      .buttonStyle(.accent)
      .padding(.top, 40)
      .padding(.horizontal)
      .disabled(vm.isLoading || !vm.isValidPhoneNumber)
      
      Text("We'll send a text with a verification code. \nMessage and data rates may apply.")
        .font(.system(size: 14, weight: .regular))
        .foregroundColor(.white)
        .padding(.top, 20)
        .padding(.horizontal, 30)
      
      Spacer()
    }
  }
}

// struct PhoneNumberView_Previews: PreviewProvider {
//    static var previews: some View {
//        PhoneNumberView()
//    }
// }
