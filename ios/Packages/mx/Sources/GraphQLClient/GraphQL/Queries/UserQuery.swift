import Foundation
import Models
import SwiftGraphQL

public extension User {
  static var selection: Selection<User, Objects.User> = Selection<User, Objects.User> {
    let id = try $0.id()
    let createdAt = try $0.createdAt()
    let updatedAt = try $0.updatedAt()
    let rawRoles = try $0.roles()
    let roles = UserRole(rawValue: rawRoles?.rawValue ?? "FAN")!
    let fanProfile = try $0.fanProfile(selection: FanProfile.selection.nullable)
    let memberOf = try $0.memberOf(
      selection: Selection<Artist, Objects.Artist> {
        let artistID = try $0.id()
        let name = try $0.name()
        let slug = try $0.slug()
        // Decides whether the share sheet offers Sell or the plan link. The
        // column is non-null; the GraphQL field is nullable only in the SDL.
        let commerceEnabled = try $0.commerceEnabled() ?? false

        return try Artist(
          id: artistID,
          createdAt: Date(),
          updatedAt: Date(),
          name: name,
          slug: slug,
          storeURL: nil,
          commerceEnabled: commerceEnabled,
          songs: $0.songs(selection: Selection<Song, Objects.Song> {
            let songID = try $0.id()
            let title = try $0.title()
            let slug = try $0.slug()

            let rawStatus = try $0.status()
            let status = Song.SongStatus(rawValue: rawStatus.rawValue) ?? .draft

            return Song(
              id: songID,
              createdAt: Date(),
              updatedAt: Date(),
              artistID: artistID,
              status: status,
              title: title,
              slug: slug,
              coverImage: nil,
              coverVideo: nil,
              price: nil,
              tier: .free,
              requiresEntitlement: false,
              userHasEntitlement: nil
            )
          }.list),
          coverImage: nil,
          coverVideo: nil
        )
      }.list
    )

    return User(
      id: id,
      createdAt: createdAt,
      updatedAt: updatedAt,
      roles: roles,
      fanProfile: fanProfile,
      memberOf: memberOf
    )
  }

  static func me() -> Selection<User, Objects.Query> {
    Selection<User, Objects.Query> {
      try $0.me(selection: User.selection)
    }
  }
}
