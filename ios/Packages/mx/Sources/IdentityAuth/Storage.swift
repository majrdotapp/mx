import Foundation

public protocol Storage {
  func get() -> Session?
  func set(value: Session)
  func remove()
}
