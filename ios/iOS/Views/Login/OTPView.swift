import SwiftUI

struct OTPView: View {
  @FocusState private var isCodeTextFieldFocused: Bool
  @StateObject var vm: LoginView.ViewModel
  
  var body: some View {
    VStack {
      Spacer()
      
      Text(vm.failedAttempts == 0 ? "My code is" : "Oops! Please try again")
        .font(.system(size: 36, weight: .regular))
        .foregroundColor(.white)
      TextField("", text: $vm.code)
        .font(.system(size: 48, weight: .regular))
        .tint(.white)
        .foregroundColor(.white)
        .textContentType(.oneTimeCode)
        .keyboardType(.numberPad)
        .multilineTextAlignment(.center)
        .focused($isCodeTextFieldFocused)
        .onAppear {
          isCodeTextFieldFocused = true
        }
      
      Button(action: {
        Task {
          await vm.handleVerifyCode()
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
      .disabled(vm.isLoading)
      
      Button("Resend Code") {
        Task {
          await vm.handleSendCode()
        }
      }
      .foregroundColor(.white)
      .font(.system(size: 14))
      .padding(.top, 10)
      
      Spacer()
    }
    .alert(
      "Something went wrong", isPresented: $vm.isPresentingNetworkError,
      actions: {
        Button("Ok", role: .cancel) {}
      },
      message: {
        Text(vm.networkErrorMessage)
      }
    )
    .overlay(alignment: .topLeading) {
      Group {
        Button(action: {
          vm.handleBack()
        }, label: {
          Image(systemName: "chevron.backward")
            .foregroundColor(.white)
            .font(.system(size: 24))
        })
      }
      .padding(.top, 20)
      .padding(.leading, 20)
    }
  }
}

// struct OTPView_Previews: PreviewProvider {
//    static var previews: some View {
//        OTPView()
//    }
// }
