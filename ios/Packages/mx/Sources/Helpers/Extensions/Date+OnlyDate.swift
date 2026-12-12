import Foundation

public extension Date {
  var onlyDate: Date? {
    let calender = Calendar.current
    var dateComponents = calender.dateComponents([.year, .month, .day], from: self)
    dateComponents.timeZone = TimeZone.current
    return calender.date(from: dateComponents)
  }
}
