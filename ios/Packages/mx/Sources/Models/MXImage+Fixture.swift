import Foundation

public extension MXImage {
  static func fixture(
    id: UUID = UUID(),
    createdAt: Date = Date(),
    updatedAt: Date = Date(),
    path: String = "https://picsum.photos/900/1600",
    aspectRatio: Double = 9 / 16
  ) -> MXImage {
    return MXImage(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      path: path,
      aspectRatio: aspectRatio
    )
  }
}
