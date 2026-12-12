import Foundation
import Helpers

public extension ProjectFeedEvent {
  static func fixture(
    id: UUID = .init(),
    updatedAt: Date = Date.random(),
    eventType: ProjectFeedEventType = .create,
    songID: UUID = .init(),
    songTitle: String = "Song Title",
    trackTitle: String = "Track Title",

    caption: String = "Commodo veniam voluptate esse officia incididunt nostrud adipisicing veniam ex. Aliqua aute consequat exercitation commodo aliquip consequat anim labore. Sit aliquip excepteur reprehenderit magna sunt. Consectetur incididunt quis aliqua."
  ) -> ProjectFeedEvent {
    let eventType = ProjectFeedEventType.create

    let song = Song(
      id: UUID(),
      title: songTitle,
      slug: songTitle.replacingOccurrences(of: " ", with: "-")
    )

    var post: Post?
    var track: Track?

    if Double.random(in: 0 ..< 1) >= 0.5 {
      post = Post(
        id: UUID(),
        caption: caption,
        images: [
          .fixture(),
          .fixture()
        ],
        videos: []
      )
    } else {
      track = Track(
        id: UUID(),
        title: trackTitle,
        caption: caption
      )
    }

    return ProjectFeedEvent(
      id: id,
      updatedAt: updatedAt,
      song: song,
      post: post,
      track: track,
      eventType: eventType
    )
  }

  static func fixtures() -> [ProjectFeedEvent] {
    let songID = UUID()
    var events: [ProjectFeedEvent] = []

    for _ in 0 ..< 10 {
      events.append(ProjectFeedEvent.fixture(songID: songID))
    }

    return events
  }
}
