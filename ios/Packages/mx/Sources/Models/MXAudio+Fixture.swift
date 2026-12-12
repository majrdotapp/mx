import Foundation

public extension MXAudio {
  static func fixture(
    id: UUID = UUID(),
    createdAt: Date = Date(),
    updatedAt: Date = Date(),
    path: String = "mx/df805ae7-c8cd-49e9-8971-d8b3445746fa/encoded/audio/city-of-addicts.m4a",
    duration: Int = 5
  ) -> MXAudio {
    return MXAudio(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      path: path,
      duration: 5
    )
  }
}
