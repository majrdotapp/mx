import AVFoundation
import Combine
import Foundation
import Helpers
import SwiftUI
import UIKit

public extension MXVideo {
  static func fixture(
    id: UUID = UUID(),
    createdAt: Date = Date(),
    updatedAt: Date = Date(),
    path: String = "mx/df805ae7-c8cd-49e9-8971-d8b3445746fa/encoded/video/e4966ea5-d32c-4993-b826-0bc9b9468812/playlist.m3u8",
    aspectRatio: Double = 9 / 16,
    poster: MXImage = MXImage.fixture(path: "mx/df805ae7-c8cd-49e9-8971-d8b3445746fa/encoded/video/e4966ea5-d32c-4993-b826-0bc9b9468812/poster.webp")
  ) -> MXVideo {
    return MXVideo(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      path: path,
      aspectRatio: aspectRatio,
      duration: 5,
      poster: poster
    )
  }
}
