import AVFoundation
import Combine
import Foundation
import Helpers
import SwiftUI
import UIKit

public extension Track {
  static func fixture(
    id: UUID = UUID(),
    createdAt: Date = Date(),
    updatedAt: Date = Date(),
    path: String = "mx/df805ae7-c8cd-49e9-8971-d8b3445746fa/encoded/video/e4966ea5-d32c-4993-b826-0bc9b9468812/playlist.m3u8"
  ) -> Track {
    return Track(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      title: "",
      caption: "",
      type: .commentary,
      sortOrder: 0,
      coverImage: .fixture(),
      audio: .fixture(),
      price: 0.0,
      tier: .free,
      requiresEntitlement: false,
      userHasEntitlement: false
    )
  }
}
