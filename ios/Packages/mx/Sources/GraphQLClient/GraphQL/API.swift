// This file was auto-generated using maticzav/swift-graphql. DO NOT EDIT MANUALLY!
import Foundation
import GraphQL
import SwiftGraphQL

// MARK: - Operations
public enum Operations {}
extension Objects.Query: GraphQLHttpOperation {
  public static var operation: GraphQLOperationKind { .query }
}
extension Objects.Mutation: GraphQLHttpOperation {
  public static var operation: GraphQLOperationKind { .mutation }
}

// MARK: - Objects
public enum Objects {}
extension Objects {
  public struct AccountDeletionRequest {}
}

extension Fields where TypeLock == Objects.AccountDeletionRequest {

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "AccountDeletionRequest",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "AccountDeletionRequest",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func updatedAt() throws -> Date? {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "AccountDeletionRequest",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func userId() throws -> String {
    let field = GraphQLField.leaf(
      field: "userId",
      parent: "AccountDeletionRequest",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias AccountDeletionRequest<W> = Selection<W, Objects.AccountDeletionRequest>
}
extension Objects {
  public struct AdminGetArtist {}
}

extension Fields where TypeLock == Objects.AdminGetArtist {

  public func artist<T>(selection: Selection<T, Objects.Artist>) throws -> T {
    let field = GraphQLField.composite(
      field: "artist",
      parent: "AdminGetArtist",
      type: "Artist",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func currentUserRole() throws -> String {
    let field = GraphQLField.leaf(
      field: "currentUserRole",
      parent: "AdminGetArtist",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias AdminGetArtist<W> = Selection<W, Objects.AdminGetArtist>
}
extension Objects {
  public struct Artist {}
}

extension Fields where TypeLock == Objects.Artist {

  public func commerceEnabled() throws -> Bool? {
    let field = GraphQLField.leaf(
      field: "commerceEnabled",
      parent: "Artist",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func contact<T>(selection: Selection<T, Objects.Contact?>) throws -> T {
    let field = GraphQLField.composite(
      field: "contact",
      parent: "Artist",
      type: "Contact",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func coverImage<T>(selection: Selection<T, Objects.Image?>) throws -> T {
    let field = GraphQLField.composite(
      field: "coverImage",
      parent: "Artist",
      type: "Image",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func coverVideo<T>(selection: Selection<T, Objects.Video?>) throws -> T {
    let field = GraphQLField.composite(
      field: "coverVideo",
      parent: "Artist",
      type: "Video",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "Artist",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func feed<T>(
    after: OptionalArgument<String> = .init(), first: OptionalArgument<Int> = .init(),
    selection: Selection<T, Objects.ProjectFeedEventConnection>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "feed",
      parent: "Artist",
      type: "ProjectFeedEventConnection",
      arguments: [
        Argument(name: "after", type: "String", value: after),
        Argument(name: "first", type: "Int", value: first),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "Artist",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func isFollowing() throws -> Bool {
    let field = GraphQLField.leaf(
      field: "isFollowing",
      parent: "Artist",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool(from: $0) }
    case .selecting:
      return Bool.mockValue
    }
  }

  public func isPublished() throws -> Bool {
    let field = GraphQLField.leaf(
      field: "isPublished",
      parent: "Artist",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool(from: $0) }
    case .selecting:
      return Bool.mockValue
    }
  }

  public func members<T>(selection: Selection<T, [Objects.User?]?>) throws -> T {
    let field = GraphQLField.composite(
      field: "members",
      parent: "Artist",
      type: "User",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func name() throws -> String {
    let field = GraphQLField.leaf(
      field: "name",
      parent: "Artist",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func slug() throws -> String {
    let field = GraphQLField.leaf(
      field: "slug",
      parent: "Artist",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func songs<T>(
    limit: OptionalArgument<Int> = .init(), slug: OptionalArgument<String> = .init(),
    selection: Selection<T, [Objects.Song]>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "songs",
      parent: "Artist",
      type: "Song",
      arguments: [
        Argument(name: "limit", type: "Int", value: limit),
        Argument(name: "slug", type: "String", value: slug),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func songsV2<T>(
    after: OptionalArgument<String> = .init(), first: OptionalArgument<Int> = .init(),
    selection: Selection<T, Objects.SongConnection>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "songsV2",
      parent: "Artist",
      type: "SongConnection",
      arguments: [
        Argument(name: "after", type: "String", value: after),
        Argument(name: "first", type: "Int", value: first),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func storeUrl() throws -> String? {
    let field = GraphQLField.leaf(
      field: "storeUrl",
      parent: "Artist",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func updatedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "Artist",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Artist<W> = Selection<W, Objects.Artist>
}
extension Objects {
  public struct ArtistConnection {}
}

extension Fields where TypeLock == Objects.ArtistConnection {

  public func edges<T>(selection: Selection<T, [Objects.ArtistEdge]>) throws -> T {
    let field = GraphQLField.composite(
      field: "edges",
      parent: "ArtistConnection",
      type: "ArtistEdge",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func pageInfo<T>(selection: Selection<T, Objects.PageInfo>) throws -> T {
    let field = GraphQLField.composite(
      field: "pageInfo",
      parent: "ArtistConnection",
      type: "PageInfo",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func totalCount() throws -> Int {
    let field = GraphQLField.leaf(
      field: "totalCount",
      parent: "ArtistConnection",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Int(from: $0) }
    case .selecting:
      return Int.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias ArtistConnection<W> = Selection<W, Objects.ArtistConnection>
}
extension Objects {
  public struct ArtistEdge {}
}

extension Fields where TypeLock == Objects.ArtistEdge {

  public func cursor() throws -> String {
    let field = GraphQLField.leaf(
      field: "cursor",
      parent: "ArtistEdge",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func node<T>(selection: Selection<T, Objects.Artist>) throws -> T {
    let field = GraphQLField.composite(
      field: "node",
      parent: "ArtistEdge",
      type: "Artist",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias ArtistEdge<W> = Selection<W, Objects.ArtistEdge>
}
extension Objects {
  public struct Audio {}
}

extension Fields where TypeLock == Objects.Audio {

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "Audio",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func duration() throws -> Int {
    let field = GraphQLField.leaf(
      field: "duration",
      parent: "Audio",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Int(from: $0) }
    case .selecting:
      return Int.mockValue
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "Audio",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func path() throws -> String {
    let field = GraphQLField.leaf(
      field: "path",
      parent: "Audio",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func updatedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "Audio",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Audio<W> = Selection<W, Objects.Audio>
}
extension Objects {
  public struct CheckoutSession {}
}

extension Fields where TypeLock == Objects.CheckoutSession {

  public func clientSecret() throws -> String {
    let field = GraphQLField.leaf(
      field: "clientSecret",
      parent: "CheckoutSession",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func id() throws -> String {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "CheckoutSession",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func paymentStatus() throws -> Enums.PaymentStatus {
    let field = GraphQLField.leaf(
      field: "paymentStatus",
      parent: "CheckoutSession",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Enums.PaymentStatus(from: $0) }
    case .selecting:
      return Enums.PaymentStatus.mockValue
    }
  }

  public func status() throws -> Enums.SessionStatus {
    let field = GraphQLField.leaf(
      field: "status",
      parent: "CheckoutSession",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Enums.SessionStatus(from: $0) }
    case .selecting:
      return Enums.SessionStatus.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias CheckoutSession<W> = Selection<W, Objects.CheckoutSession>
}
extension Objects {
  public struct ClientVersionPolicyResult {}
}

extension Fields where TypeLock == Objects.ClientVersionPolicyResult {
  /// Set when status is UPGRADE_REQUIRED.

  public func cause() throws -> Enums.ClientVersionUpgradeCause? {
    let field = GraphQLField.leaf(
      field: "cause",
      parent: "ClientVersionPolicyResult",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) {
        try Enums.ClientVersionUpgradeCause?(from: $0)
      }
    case .selecting:
      return nil
    }
  }
  /// Lowest allowed version; set when cause is BELOW_MINIMUM.

  public func minimumVersion() throws -> String? {
    let field = GraphQLField.leaf(
      field: "minimumVersion",
      parent: "ClientVersionPolicyResult",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func status() throws -> Enums.ClientVersionStatus {
    let field = GraphQLField.leaf(
      field: "status",
      parent: "ClientVersionPolicyResult",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Enums.ClientVersionStatus(from: $0) }
    case .selecting:
      return Enums.ClientVersionStatus.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias ClientVersionPolicyResult<W> = Selection<W, Objects.ClientVersionPolicyResult>
}
extension Objects {
  public struct Commentary {}
}

extension Fields where TypeLock == Objects.Commentary {

  public func audio<T>(selection: Selection<T, [Objects.Audio]>) throws -> T {
    let field = GraphQLField.composite(
      field: "audio",
      parent: "Commentary",
      type: "Audio",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "Commentary",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "Commentary",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func length() throws -> Int {
    let field = GraphQLField.leaf(
      field: "length",
      parent: "Commentary",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Int(from: $0) }
    case .selecting:
      return Int.mockValue
    }
  }

  public func start() throws -> Int {
    let field = GraphQLField.leaf(
      field: "start",
      parent: "Commentary",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Int(from: $0) }
    case .selecting:
      return Int.mockValue
    }
  }

  public func text() throws -> String {
    let field = GraphQLField.leaf(
      field: "text",
      parent: "Commentary",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func updatedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "Commentary",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Commentary<W> = Selection<W, Objects.Commentary>
}
extension Objects {
  public struct Contact {}
}

extension Fields where TypeLock == Objects.Contact {

  public func birthday() throws -> AnyCodable? {
    let field = GraphQLField.leaf(
      field: "birthday",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try AnyCodable?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func city() throws -> String? {
    let field = GraphQLField.leaf(
      field: "city",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func company() throws -> String? {
    let field = GraphQLField.leaf(
      field: "company",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func country() throws -> String? {
    let field = GraphQLField.leaf(
      field: "country",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func email() throws -> String? {
    let field = GraphQLField.leaf(
      field: "email",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func firstName() throws -> String? {
    let field = GraphQLField.leaf(
      field: "firstName",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func lastName() throws -> String? {
    let field = GraphQLField.leaf(
      field: "lastName",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func phone() throws -> String? {
    let field = GraphQLField.leaf(
      field: "phone",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func state() throws -> String? {
    let field = GraphQLField.leaf(
      field: "state",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func street() throws -> String? {
    let field = GraphQLField.leaf(
      field: "street",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func street2() throws -> String? {
    let field = GraphQLField.leaf(
      field: "street2",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func title() throws -> String? {
    let field = GraphQLField.leaf(
      field: "title",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func type() throws -> Enums.ContactType? {
    let field = GraphQLField.leaf(
      field: "type",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Enums.ContactType?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func updatedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func zip() throws -> String? {
    let field = GraphQLField.leaf(
      field: "zip",
      parent: "Contact",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Contact<W> = Selection<W, Objects.Contact>
}
extension Objects {
  public struct DeviceToken {}
}

extension Fields where TypeLock == Objects.DeviceToken {

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "DeviceToken",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "DeviceToken",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func token() throws -> String {
    let field = GraphQLField.leaf(
      field: "token",
      parent: "DeviceToken",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func updatedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "DeviceToken",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func userId() throws -> String {
    let field = GraphQLField.leaf(
      field: "userId",
      parent: "DeviceToken",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias DeviceToken<W> = Selection<W, Objects.DeviceToken>
}
extension Objects {
  public struct Entitlement {}
}

extension Fields where TypeLock == Objects.Entitlement {

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "Entitlement",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "Entitlement",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func post<T>(selection: Selection<T, Objects.Post?>) throws -> T {
    let field = GraphQLField.composite(
      field: "post",
      parent: "Entitlement",
      type: "Post",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func postId() throws -> UUID? {
    let field = GraphQLField.leaf(
      field: "postId",
      parent: "Entitlement",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func song<T>(selection: Selection<T, Objects.Song?>) throws -> T {
    let field = GraphQLField.composite(
      field: "song",
      parent: "Entitlement",
      type: "Song",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func songId() throws -> UUID? {
    let field = GraphQLField.leaf(
      field: "songId",
      parent: "Entitlement",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func track<T>(selection: Selection<T, Objects.Track?>) throws -> T {
    let field = GraphQLField.composite(
      field: "track",
      parent: "Entitlement",
      type: "Track",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func trackId() throws -> UUID? {
    let field = GraphQLField.leaf(
      field: "trackId",
      parent: "Entitlement",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func transaction<T>(selection: Selection<T, Objects.Transaction?>) throws -> T {
    let field = GraphQLField.composite(
      field: "transaction",
      parent: "Entitlement",
      type: "Transaction",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func transactionId() throws -> String? {
    let field = GraphQLField.leaf(
      field: "transactionId",
      parent: "Entitlement",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func updatedAt() throws -> Date? {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "Entitlement",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func user<T>(selection: Selection<T, Objects.User>) throws -> T {
    let field = GraphQLField.composite(
      field: "user",
      parent: "Entitlement",
      type: "User",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func userId() throws -> String {
    let field = GraphQLField.leaf(
      field: "userId",
      parent: "Entitlement",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Entitlement<W> = Selection<W, Objects.Entitlement>
}
extension Objects {
  public struct FanProfile {}
}

extension Fields where TypeLock == Objects.FanProfile {

  public func birthday() throws -> Date? {
    let field = GraphQLField.leaf(
      field: "birthday",
      parent: "FanProfile",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func email() throws -> String? {
    let field = GraphQLField.leaf(
      field: "email",
      parent: "FanProfile",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func followingArtists<T>(selection: Selection<T, [Objects.Artist]>) throws -> T {
    let field = GraphQLField.composite(
      field: "followingArtists",
      parent: "FanProfile",
      type: "Artist",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func followingSongs<T>(selection: Selection<T, [Objects.Song]>) throws -> T {
    let field = GraphQLField.composite(
      field: "followingSongs",
      parent: "FanProfile",
      type: "Song",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "FanProfile",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func location() throws -> String? {
    let field = GraphQLField.leaf(
      field: "location",
      parent: "FanProfile",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func phone() throws -> String? {
    let field = GraphQLField.leaf(
      field: "phone",
      parent: "FanProfile",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func userId() throws -> String {
    let field = GraphQLField.leaf(
      field: "userId",
      parent: "FanProfile",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias FanProfile<W> = Selection<W, Objects.FanProfile>
}
extension Objects {
  public struct Image {}
}

extension Fields where TypeLock == Objects.Image {

  public func aspectRatio() throws -> Double {
    let field = GraphQLField.leaf(
      field: "aspectRatio",
      parent: "Image",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Double(from: $0) }
    case .selecting:
      return Double.mockValue
    }
  }

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "Image",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "Image",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func path() throws -> String {
    let field = GraphQLField.leaf(
      field: "path",
      parent: "Image",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func updatedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "Image",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Image<W> = Selection<W, Objects.Image>
}
extension Objects {
  public struct LyricSection {}
}

extension Fields where TypeLock == Objects.LyricSection {

  public func commentary<T>(selection: Selection<T, [Objects.Commentary]>) throws -> T {
    let field = GraphQLField.composite(
      field: "commentary",
      parent: "LyricSection",
      type: "Commentary",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "LyricSection",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "LyricSection",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func sortOrder() throws -> Int {
    let field = GraphQLField.leaf(
      field: "sortOrder",
      parent: "LyricSection",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Int(from: $0) }
    case .selecting:
      return Int.mockValue
    }
  }

  public func text() throws -> String {
    let field = GraphQLField.leaf(
      field: "text",
      parent: "LyricSection",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func type() throws -> Enums.LyricSectionType {
    let field = GraphQLField.leaf(
      field: "type",
      parent: "LyricSection",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Enums.LyricSectionType(from: $0) }
    case .selecting:
      return Enums.LyricSectionType.mockValue
    }
  }

  public func updatedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "LyricSection",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias LyricSection<W> = Selection<W, Objects.LyricSection>
}
extension Objects {
  public struct Mutation {}
}

extension Fields where TypeLock == Objects.Mutation {
  /// Elevates the calling account to ARTIST by provisioning its artist. The
  /// verified phone comes from the session (stamped from the identity claim at
  /// provisioning), never from the input.

  public func completeArtistSignup<T>(
    input: InputObjects.CompleteArtistSignupInput, selection: Selection<T, Objects.User>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "completeArtistSignup",
      parent: "Mutation",
      type: "User",
      arguments: [Argument(name: "input", type: "CompleteArtistSignupInput!", value: input)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func completeCheckoutSession(id: String) throws -> Bool? {
    let field = GraphQLField.leaf(
      field: "completeCheckoutSession",
      parent: "Mutation",
      arguments: [Argument(name: "id", type: "String!", value: id)]
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func completeTransaction<T>(
    id: UUID, input: InputObjects.CompleteTransactionInput,
    selection: Selection<T, Objects.Transaction>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "completeTransaction",
      parent: "Mutation",
      type: "Transaction",
      arguments: [
        Argument(name: "id", type: "UUID!", value: id),
        Argument(name: "input", type: "CompleteTransactionInput!", value: input),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func createAccountDeletionRequest<T>(
    selection: Selection<T, Objects.AccountDeletionRequest>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "createAccountDeletionRequest",
      parent: "Mutation",
      type: "AccountDeletionRequest",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func createArtist<T>(
    input: InputObjects.CreateArtistInput, selection: Selection<T, Objects.Artist>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "createArtist",
      parent: "Mutation",
      type: "Artist",
      arguments: [Argument(name: "input", type: "CreateArtistInput!", value: input)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func createCheckoutSession<T>(
    input: InputObjects.CreateCheckoutSessionInput, selection: Selection<T, Objects.CheckoutSession>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "createCheckoutSession",
      parent: "Mutation",
      type: "CheckoutSession",
      arguments: [Argument(name: "input", type: "CreateCheckoutSessionInput!", value: input)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func createPost<T>(
    artistId: OptionalArgument<UUID> = .init(), input: InputObjects.CreatePostInput,
    songId: OptionalArgument<UUID> = .init(), songSlug: OptionalArgument<String> = .init(),
    selection: Selection<T, Objects.Post>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "createPost",
      parent: "Mutation",
      type: "Post",
      arguments: [
        Argument(name: "artistId", type: "UUID", value: artistId),
        Argument(name: "input", type: "CreatePostInput!", value: input),
        Argument(name: "songId", type: "UUID", value: songId),
        Argument(name: "songSlug", type: "String", value: songSlug),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func createSong<T>(
    artistId: OptionalArgument<UUID> = .init(), artistSlug: OptionalArgument<String> = .init(),
    input: InputObjects.SongInput, selection: Selection<T, Objects.Song>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "createSong",
      parent: "Mutation",
      type: "Song",
      arguments: [
        Argument(name: "artistId", type: "UUID", value: artistId),
        Argument(name: "artistSlug", type: "String", value: artistSlug),
        Argument(name: "input", type: "SongInput!", value: input),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func createTrack<T>(
    input: InputObjects.CreateTrackInput, songId: OptionalArgument<UUID> = .init(),
    songSlug: OptionalArgument<String> = .init(), selection: Selection<T, Objects.Track>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "createTrack",
      parent: "Mutation",
      type: "Track",
      arguments: [
        Argument(name: "input", type: "CreateTrackInput!", value: input),
        Argument(name: "songId", type: "UUID", value: songId),
        Argument(name: "songSlug", type: "String", value: songSlug),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func createTransaction<T>(
    input: InputObjects.CreateTransactionInput, selection: Selection<T, Objects.Transaction>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "createTransaction",
      parent: "Mutation",
      type: "Transaction",
      arguments: [Argument(name: "input", type: "CreateTransactionInput!", value: input)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func createTransactionPaymentIntent<T>(
    transactionId: UUID, selection: Selection<T, Objects.StripePaymentIntent>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "createTransactionPaymentIntent",
      parent: "Mutation",
      type: "StripePaymentIntent",
      arguments: [Argument(name: "transactionId", type: "UUID!", value: transactionId)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func createUploads<T>(
    input: [InputObjects.UploadInput], selection: Selection<T, [Objects.Upload]>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "createUploads",
      parent: "Mutation",
      type: "Upload",
      arguments: [Argument(name: "input", type: "[UploadInput!]!", value: input)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func deleteArtist(id: UUID) throws -> Bool? {
    let field = GraphQLField.leaf(
      field: "deleteArtist",
      parent: "Mutation",
      arguments: [Argument(name: "id", type: "UUID!", value: id)]
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func deletePost(id: UUID) throws -> Bool? {
    let field = GraphQLField.leaf(
      field: "deletePost",
      parent: "Mutation",
      arguments: [Argument(name: "id", type: "UUID!", value: id)]
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func deleteSong(id: UUID) throws -> Bool? {
    let field = GraphQLField.leaf(
      field: "deleteSong",
      parent: "Mutation",
      arguments: [Argument(name: "id", type: "UUID!", value: id)]
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func deleteTrack(id: UUID) throws -> Bool? {
    let field = GraphQLField.leaf(
      field: "deleteTrack",
      parent: "Mutation",
      arguments: [Argument(name: "id", type: "UUID!", value: id)]
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func deleteUpload(id: UUID) throws -> Bool? {
    let field = GraphQLField.leaf(
      field: "deleteUpload",
      parent: "Mutation",
      arguments: [Argument(name: "id", type: "UUID!", value: id)]
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func deleteUser(id: UUID) throws -> Bool? {
    let field = GraphQLField.leaf(
      field: "deleteUser",
      parent: "Mutation",
      arguments: [Argument(name: "id", type: "UUID!", value: id)]
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func followArtist<T>(artistId: UUID, selection: Selection<T, Objects.FanProfile>) throws
    -> T
  {
    let field = GraphQLField.composite(
      field: "followArtist",
      parent: "Mutation",
      type: "FanProfile",
      arguments: [Argument(name: "artistId", type: "UUID!", value: artistId)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func followSong<T>(songId: UUID, selection: Selection<T, Objects.FanProfile>) throws -> T {
    let field = GraphQLField.composite(
      field: "followSong",
      parent: "Mutation",
      type: "FanProfile",
      arguments: [Argument(name: "songId", type: "UUID!", value: songId)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func grantEntitlement<T>(
    input: InputObjects.GrantEntitlementInput, selection: Selection<T, Objects.Entitlement>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "grantEntitlement",
      parent: "Mutation",
      type: "Entitlement",
      arguments: [Argument(name: "input", type: "GrantEntitlementInput!", value: input)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func importSong(input: String) throws -> String {
    let field = GraphQLField.leaf(
      field: "importSong",
      parent: "Mutation",
      arguments: [Argument(name: "input", type: "JSONObject!", value: input)]
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func publishSong(id: UUID, publishedAt: OptionalArgument<Date> = .init()) throws -> String
  {
    let field = GraphQLField.leaf(
      field: "publishSong",
      parent: "Mutation",
      arguments: [
        Argument(name: "id", type: "UUID!", value: id),
        Argument(name: "publishedAt", type: "DateTime", value: publishedAt),
      ]
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func revokeEntitlement<T>(id: UUID, selection: Selection<T, Objects.Entitlement>) throws
    -> T
  {
    let field = GraphQLField.composite(
      field: "revokeEntitlement",
      parent: "Mutation",
      type: "Entitlement",
      arguments: [Argument(name: "id", type: "UUID!", value: id)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func setCoverMedia<T>(
    input: InputObjects.SetCoverMediaInput, songId: UUID, selection: Selection<T, Objects.Song>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "setCoverMedia",
      parent: "Mutation",
      type: "Song",
      arguments: [
        Argument(name: "input", type: "SetCoverMediaInput!", value: input),
        Argument(name: "songId", type: "UUID!", value: songId),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func setProfileMedia<T>(
    id: OptionalArgument<UUID> = .init(), input: InputObjects.SetProfileMediaInput,
    slug: OptionalArgument<String> = .init(), selection: Selection<T, Objects.Artist>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "setProfileMedia",
      parent: "Mutation",
      type: "Artist",
      arguments: [
        Argument(name: "id", type: "UUID", value: id),
        Argument(name: "input", type: "SetProfileMediaInput!", value: input),
        Argument(name: "slug", type: "String", value: slug),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func unfollowArtist<T>(artistId: UUID, selection: Selection<T, Objects.FanProfile>) throws
    -> T
  {
    let field = GraphQLField.composite(
      field: "unfollowArtist",
      parent: "Mutation",
      type: "FanProfile",
      arguments: [Argument(name: "artistId", type: "UUID!", value: artistId)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func unfollowSong<T>(songId: UUID, selection: Selection<T, Objects.FanProfile>) throws -> T
  {
    let field = GraphQLField.composite(
      field: "unfollowSong",
      parent: "Mutation",
      type: "FanProfile",
      arguments: [Argument(name: "songId", type: "UUID!", value: songId)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func updateArtist<T>(
    id: UUID, input: InputObjects.UpdateArtistInput, selection: Selection<T, Objects.Artist>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "updateArtist",
      parent: "Mutation",
      type: "Artist",
      arguments: [
        Argument(name: "id", type: "UUID!", value: id),
        Argument(name: "input", type: "UpdateArtistInput!", value: input),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func updateContact<T>(
    id: UUID, input: InputObjects.ContactInput, selection: Selection<T, Objects.Contact>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "updateContact",
      parent: "Mutation",
      type: "Contact",
      arguments: [
        Argument(name: "id", type: "UUID!", value: id),
        Argument(name: "input", type: "ContactInput!", value: input),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func updateDeviceToken<T>(token: String, selection: Selection<T, Objects.DeviceToken>)
    throws -> T
  {
    let field = GraphQLField.composite(
      field: "updateDeviceToken",
      parent: "Mutation",
      type: "DeviceToken",
      arguments: [Argument(name: "token", type: "String!", value: token)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func updateFanProfile<T>(
    input: InputObjects.UpdateFanProfileInput, userId: String,
    selection: Selection<T, Objects.FanProfile>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "updateFanProfile",
      parent: "Mutation",
      type: "FanProfile",
      arguments: [
        Argument(name: "input", type: "UpdateFanProfileInput!", value: input),
        Argument(name: "userId", type: "String!", value: userId),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func updateLyrics(input: String, songId: UUID) throws -> String {
    let field = GraphQLField.leaf(
      field: "updateLyrics",
      parent: "Mutation",
      arguments: [
        Argument(name: "input", type: "JSONObject!", value: input),
        Argument(name: "songId", type: "UUID!", value: songId),
      ]
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func updatePost<T>(
    id: UUID, input: InputObjects.UpdatePostInput, selection: Selection<T, Objects.Post>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "updatePost",
      parent: "Mutation",
      type: "Post",
      arguments: [
        Argument(name: "id", type: "UUID!", value: id),
        Argument(name: "input", type: "UpdatePostInput!", value: input),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func updateSong<T>(
    id: UUID, input: InputObjects.UpdateSongInput, selection: Selection<T, Objects.Song>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "updateSong",
      parent: "Mutation",
      type: "Song",
      arguments: [
        Argument(name: "id", type: "UUID!", value: id),
        Argument(name: "input", type: "UpdateSongInput!", value: input),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func updateTrack<T>(
    id: UUID, input: InputObjects.UpdateTrackInput, selection: Selection<T, Objects.Track>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "updateTrack",
      parent: "Mutation",
      type: "Track",
      arguments: [
        Argument(name: "id", type: "UUID!", value: id),
        Argument(name: "input", type: "UpdateTrackInput!", value: input),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Mutation<W> = Selection<W, Objects.Mutation>
}
extension Objects {
  public struct PageInfo {}
}

extension Fields where TypeLock == Objects.PageInfo {

  public func endCursor() throws -> String? {
    let field = GraphQLField.leaf(
      field: "endCursor",
      parent: "PageInfo",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func hasNextPage() throws -> Bool {
    let field = GraphQLField.leaf(
      field: "hasNextPage",
      parent: "PageInfo",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool(from: $0) }
    case .selecting:
      return Bool.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias PageInfo<W> = Selection<W, Objects.PageInfo>
}
extension Objects {
  public struct Post {}
}

extension Fields where TypeLock == Objects.Post {

  public func artist<T>(selection: Selection<T, Objects.Artist?>) throws -> T {
    let field = GraphQLField.composite(
      field: "artist",
      parent: "Post",
      type: "Artist",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func caption() throws -> String {
    let field = GraphQLField.leaf(
      field: "caption",
      parent: "Post",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "Post",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "Post",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  @available(
    *, deprecated, message: "Posts can now contain multiple images. Use images field instead."
  )
  public func image<T>(selection: Selection<T, Objects.Image?>) throws -> T {
    let field = GraphQLField.composite(
      field: "image",
      parent: "Post",
      type: "Image",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func images<T>(selection: Selection<T, [Objects.Image]>) throws -> T {
    let field = GraphQLField.composite(
      field: "images",
      parent: "Post",
      type: "Image",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func price() throws -> Decimal? {
    let field = GraphQLField.leaf(
      field: "price",
      parent: "Post",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Decimal?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func requiresEntitlement() throws -> Bool {
    let field = GraphQLField.leaf(
      field: "requiresEntitlement",
      parent: "Post",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool(from: $0) }
    case .selecting:
      return Bool.mockValue
    }
  }

  public func song<T>(selection: Selection<T, Objects.Song>) throws -> T {
    let field = GraphQLField.composite(
      field: "song",
      parent: "Post",
      type: "Song",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func takenAt() throws -> Date? {
    let field = GraphQLField.leaf(
      field: "takenAt",
      parent: "Post",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func tier() throws -> Enums.OfferTier {
    let field = GraphQLField.leaf(
      field: "tier",
      parent: "Post",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Enums.OfferTier(from: $0) }
    case .selecting:
      return Enums.OfferTier.mockValue
    }
  }

  public func title() throws -> String {
    let field = GraphQLField.leaf(
      field: "title",
      parent: "Post",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func updatedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "Post",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func userHasEntitlement() throws -> Bool? {
    let field = GraphQLField.leaf(
      field: "userHasEntitlement",
      parent: "Post",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool?(from: $0) }
    case .selecting:
      return nil
    }
  }

  @available(
    *, deprecated, message: "Posts can now contain multiple videos. Use vidoes field instead."
  )
  public func video<T>(selection: Selection<T, Objects.Video?>) throws -> T {
    let field = GraphQLField.composite(
      field: "video",
      parent: "Post",
      type: "Video",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func videos<T>(selection: Selection<T, [Objects.Video]>) throws -> T {
    let field = GraphQLField.composite(
      field: "videos",
      parent: "Post",
      type: "Video",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Post<W> = Selection<W, Objects.Post>
}
extension Objects {
  public struct PostConnection {}
}

extension Fields where TypeLock == Objects.PostConnection {

  public func edges<T>(selection: Selection<T, [Objects.PostEdge]>) throws -> T {
    let field = GraphQLField.composite(
      field: "edges",
      parent: "PostConnection",
      type: "PostEdge",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func pageInfo<T>(selection: Selection<T, Objects.PageInfo>) throws -> T {
    let field = GraphQLField.composite(
      field: "pageInfo",
      parent: "PostConnection",
      type: "PageInfo",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func totalCount() throws -> Int {
    let field = GraphQLField.leaf(
      field: "totalCount",
      parent: "PostConnection",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Int(from: $0) }
    case .selecting:
      return Int.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias PostConnection<W> = Selection<W, Objects.PostConnection>
}
extension Objects {
  public struct PostEdge {}
}

extension Fields where TypeLock == Objects.PostEdge {

  public func cursor() throws -> String {
    let field = GraphQLField.leaf(
      field: "cursor",
      parent: "PostEdge",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func node<T>(selection: Selection<T, Objects.Post>) throws -> T {
    let field = GraphQLField.composite(
      field: "node",
      parent: "PostEdge",
      type: "Post",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias PostEdge<W> = Selection<W, Objects.PostEdge>
}
extension Objects {
  public struct Product {}
}

extension Fields where TypeLock == Objects.Product {

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "Product",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func defaultPrice() throws -> Decimal {
    let field = GraphQLField.leaf(
      field: "defaultPrice",
      parent: "Product",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Decimal(from: $0) }
    case .selecting:
      return Decimal.mockValue
    }
  }

  public func defaultPriceId() throws -> String {
    let field = GraphQLField.leaf(
      field: "defaultPriceId",
      parent: "Product",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func entitlementId() throws -> String {
    let field = GraphQLField.leaf(
      field: "entitlementId",
      parent: "Product",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func entitlementLookupKey() throws -> String {
    let field = GraphQLField.leaf(
      field: "entitlementLookupKey",
      parent: "Product",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func featureId() throws -> String {
    let field = GraphQLField.leaf(
      field: "featureId",
      parent: "Product",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func id() throws -> String {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "Product",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func marketingFeatures() throws -> [String?] {
    let field = GraphQLField.leaf(
      field: "marketingFeatures",
      parent: "Product",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try [String?](from: $0) }
    case .selecting:
      return []
    }
  }

  public func name() throws -> String {
    let field = GraphQLField.leaf(
      field: "name",
      parent: "Product",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func recurringInterval() throws -> Enums.RecurringInterval? {
    let field = GraphQLField.leaf(
      field: "recurringInterval",
      parent: "Product",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Enums.RecurringInterval?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func updatedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "Product",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Product<W> = Selection<W, Objects.Product>
}
extension Objects {
  public struct ProjectFeedEvent {}
}

extension Fields where TypeLock == Objects.ProjectFeedEvent {

  public func artist<T>(selection: Selection<T, Objects.Artist>) throws -> T {
    let field = GraphQLField.composite(
      field: "artist",
      parent: "ProjectFeedEvent",
      type: "Artist",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func eventType() throws -> Enums.ProjectFeedEventType {
    let field = GraphQLField.leaf(
      field: "eventType",
      parent: "ProjectFeedEvent",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Enums.ProjectFeedEventType(from: $0) }
    case .selecting:
      return Enums.ProjectFeedEventType.mockValue
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "ProjectFeedEvent",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func post<T>(selection: Selection<T, Objects.Post?>) throws -> T {
    let field = GraphQLField.composite(
      field: "post",
      parent: "ProjectFeedEvent",
      type: "Post",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func song<T>(selection: Selection<T, Objects.Song>) throws -> T {
    let field = GraphQLField.composite(
      field: "song",
      parent: "ProjectFeedEvent",
      type: "Song",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func track<T>(selection: Selection<T, Objects.Track?>) throws -> T {
    let field = GraphQLField.composite(
      field: "track",
      parent: "ProjectFeedEvent",
      type: "Track",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func updatedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "ProjectFeedEvent",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias ProjectFeedEvent<W> = Selection<W, Objects.ProjectFeedEvent>
}
extension Objects {
  public struct ProjectFeedEventConnection {}
}

extension Fields where TypeLock == Objects.ProjectFeedEventConnection {

  public func edges<T>(selection: Selection<T, [Objects.ProjectFeedEventEdge]>) throws -> T {
    let field = GraphQLField.composite(
      field: "edges",
      parent: "ProjectFeedEventConnection",
      type: "ProjectFeedEventEdge",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func pageInfo<T>(selection: Selection<T, Objects.PageInfo>) throws -> T {
    let field = GraphQLField.composite(
      field: "pageInfo",
      parent: "ProjectFeedEventConnection",
      type: "PageInfo",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func totalCount() throws -> Int {
    let field = GraphQLField.leaf(
      field: "totalCount",
      parent: "ProjectFeedEventConnection",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Int(from: $0) }
    case .selecting:
      return Int.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias ProjectFeedEventConnection<W> = Selection<W, Objects.ProjectFeedEventConnection>
}
extension Objects {
  public struct ProjectFeedEventEdge {}
}

extension Fields where TypeLock == Objects.ProjectFeedEventEdge {

  public func cursor() throws -> String {
    let field = GraphQLField.leaf(
      field: "cursor",
      parent: "ProjectFeedEventEdge",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func node<T>(selection: Selection<T, Objects.ProjectFeedEvent>) throws -> T {
    let field = GraphQLField.composite(
      field: "node",
      parent: "ProjectFeedEventEdge",
      type: "ProjectFeedEvent",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias ProjectFeedEventEdge<W> = Selection<W, Objects.ProjectFeedEventEdge>
}
extension Objects {
  public struct Query {}
}

extension Fields where TypeLock == Objects.Query {

  public func adminGetArtist<T>(
    id: OptionalArgument<UUID> = .init(), slug: OptionalArgument<String> = .init(),
    selection: Selection<T, Objects.AdminGetArtist>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "adminGetArtist",
      parent: "Query",
      type: "AdminGetArtist",
      arguments: [
        Argument(name: "id", type: "UUID", value: id),
        Argument(name: "slug", type: "String", value: slug),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func adminGetArtists<T>(selection: Selection<T, [Objects.Artist]>) throws -> T {
    let field = GraphQLField.composite(
      field: "adminGetArtists",
      parent: "Query",
      type: "Artist",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func adminGetSong<T>(
    id: OptionalArgument<UUID> = .init(), slug: OptionalArgument<String> = .init(),
    selection: Selection<T, Objects.Song>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "adminGetSong",
      parent: "Query",
      type: "Song",
      arguments: [
        Argument(name: "id", type: "UUID", value: id),
        Argument(name: "slug", type: "String", value: slug),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func adminGetSongs<T>(selection: Selection<T, [Objects.Song]>) throws -> T {
    let field = GraphQLField.composite(
      field: "adminGetSongs",
      parent: "Query",
      type: "Song",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func adminGetTransactions<T>(selection: Selection<T, [Objects.Transaction]>) throws -> T {
    let field = GraphQLField.composite(
      field: "adminGetTransactions",
      parent: "Query",
      type: "Transaction",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func adminGetUser<T>(id: UUID, selection: Selection<T, Objects.User>) throws -> T {
    let field = GraphQLField.composite(
      field: "adminGetUser",
      parent: "Query",
      type: "User",
      arguments: [Argument(name: "id", type: "UUID!", value: id)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func adminGetUsers<T>(selection: Selection<T, [Objects.User]>) throws -> T {
    let field = GraphQLField.composite(
      field: "adminGetUsers",
      parent: "Query",
      type: "User",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func artist<T>(
    id: OptionalArgument<UUID> = .init(), slug: OptionalArgument<String> = .init(),
    selection: Selection<T, Objects.Artist?>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "artist",
      parent: "Query",
      type: "Artist",
      arguments: [
        Argument(name: "id", type: "UUID", value: id),
        Argument(name: "slug", type: "String", value: slug),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func artists<T>(
    after: OptionalArgument<String> = .init(), first: OptionalArgument<Int> = .init(),
    limit: OptionalArgument<Int> = .init(), selection: Selection<T, [Objects.Artist]>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "artists",
      parent: "Query",
      type: "Artist",
      arguments: [
        Argument(name: "after", type: "String", value: after),
        Argument(name: "first", type: "Int", value: first),
        Argument(name: "limit", type: "Int", value: limit),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func artistsV2<T>(
    after: OptionalArgument<String> = .init(), first: OptionalArgument<Int> = .init(),
    selection: Selection<T, Objects.ArtistConnection>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "artistsV2",
      parent: "Query",
      type: "ArtistConnection",
      arguments: [
        Argument(name: "after", type: "String", value: after),
        Argument(name: "first", type: "Int", value: first),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func checkoutSession<T>(id: String, selection: Selection<T, Objects.CheckoutSession>)
    throws -> T
  {
    let field = GraphQLField.composite(
      field: "checkoutSession",
      parent: "Query",
      type: "CheckoutSession",
      arguments: [Argument(name: "id", type: "String!", value: id)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func clientVersionPolicy<T>(
    platform: String, version: String, selection: Selection<T, Objects.ClientVersionPolicyResult>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "clientVersionPolicy",
      parent: "Query",
      type: "ClientVersionPolicyResult",
      arguments: [
        Argument(name: "platform", type: "String!", value: platform),
        Argument(name: "version", type: "String!", value: version),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func discoverPosts<T>(
    after: OptionalArgument<String> = .init(), first: OptionalArgument<Int> = .init(), seed: Double,
    selection: Selection<T, Objects.PostConnection>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "discoverPosts",
      parent: "Query",
      type: "PostConnection",
      arguments: [
        Argument(name: "after", type: "String", value: after),
        Argument(name: "first", type: "Int", value: first),
        Argument(name: "seed", type: "Float!", value: seed),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func entitlement<T>(id: UUID, selection: Selection<T, Objects.Entitlement?>) throws -> T {
    let field = GraphQLField.composite(
      field: "entitlement",
      parent: "Query",
      type: "Entitlement",
      arguments: [Argument(name: "id", type: "UUID!", value: id)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func entitlements<T>(
    songId: OptionalArgument<UUID> = .init(), userId: OptionalArgument<UUID> = .init(),
    selection: Selection<T, [Objects.Entitlement]>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "entitlements",
      parent: "Query",
      type: "Entitlement",
      arguments: [
        Argument(name: "songId", type: "UUID", value: songId),
        Argument(name: "userId", type: "UUID", value: userId),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func fanProfile<T>(userId: String, selection: Selection<T, Objects.FanProfile?>) throws
    -> T
  {
    let field = GraphQLField.composite(
      field: "fanProfile",
      parent: "Query",
      type: "FanProfile",
      arguments: [Argument(name: "userId", type: "String!", value: userId)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func me<T>(selection: Selection<T, Objects.User>) throws -> T {
    let field = GraphQLField.composite(
      field: "me",
      parent: "Query",
      type: "User",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func product<T>(id: String, selection: Selection<T, Objects.Product?>) throws -> T {
    let field = GraphQLField.composite(
      field: "product",
      parent: "Query",
      type: "Product",
      arguments: [Argument(name: "id", type: "String!", value: id)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func products<T>(selection: Selection<T, [Objects.Product]>) throws -> T {
    let field = GraphQLField.composite(
      field: "products",
      parent: "Query",
      type: "Product",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }
  /// Fetches the Redwood root schema.

  public func redwood<T>(selection: Selection<T, Objects.Redwood?>) throws -> T {
    let field = GraphQLField.composite(
      field: "redwood",
      parent: "Query",
      type: "Redwood",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func revenueReport<T>(
    artistId: OptionalArgument<UUID> = .init(), selection: Selection<T, Objects.RevenueReport>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "revenueReport",
      parent: "Query",
      type: "RevenueReport",
      arguments: [Argument(name: "artistId", type: "UUID", value: artistId)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func search<T>(
    n: OptionalArgument<Int> = .init(), query: String,
    selection: Selection<T, [Objects.SearchResult]>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "search",
      parent: "Query",
      type: "SearchResult",
      arguments: [
        Argument(name: "n", type: "Int", value: n),
        Argument(name: "query", type: "String!", value: query),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func sellingTerms<T>(selection: Selection<T, Objects.SellingTerms>) throws -> T {
    let field = GraphQLField.composite(
      field: "sellingTerms",
      parent: "Query",
      type: "SellingTerms",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func song<T>(
    artistSlug: OptionalArgument<String> = .init(), id: OptionalArgument<UUID> = .init(),
    songSlug: OptionalArgument<String> = .init(), selection: Selection<T, Objects.Song?>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "song",
      parent: "Query",
      type: "Song",
      arguments: [
        Argument(name: "artistSlug", type: "String", value: artistSlug),
        Argument(name: "id", type: "UUID", value: id),
        Argument(name: "songSlug", type: "String", value: songSlug),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func songs<T>(
    artistSlug: OptionalArgument<String> = .init(), id: OptionalArgument<UUID> = .init(),
    limit: OptionalArgument<Int> = .init(), songSlug: OptionalArgument<String> = .init(),
    selection: Selection<T, [Objects.Song?]?>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "songs",
      parent: "Query",
      type: "Song",
      arguments: [
        Argument(name: "artistSlug", type: "String", value: artistSlug),
        Argument(name: "id", type: "UUID", value: id),
        Argument(name: "limit", type: "Int", value: limit),
        Argument(name: "songSlug", type: "String", value: songSlug),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func supportedClients<T>(
    endpoint: OptionalArgument<String> = .init(), selection: Selection<T, [Objects.SupportedClient]>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "supportedClients",
      parent: "Query",
      type: "SupportedClient",
      arguments: [Argument(name: "endpoint", type: "String", value: endpoint)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func transaction<T>(id: UUID, selection: Selection<T, Objects.Transaction?>) throws -> T {
    let field = GraphQLField.composite(
      field: "transaction",
      parent: "Query",
      type: "Transaction",
      arguments: [Argument(name: "id", type: "UUID!", value: id)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Query<W> = Selection<W, Objects.Query>
}
extension Objects {
  public struct Redwood {}
}

extension Fields where TypeLock == Objects.Redwood {
  /// The current user.

  public func currentUser() throws -> String? {
    let field = GraphQLField.leaf(
      field: "currentUser",
      parent: "Redwood",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }
  /// The version of Prisma.

  public func prismaVersion() throws -> String? {
    let field = GraphQLField.leaf(
      field: "prismaVersion",
      parent: "Redwood",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }
  /// The version of Redwood.

  public func version() throws -> String? {
    let field = GraphQLField.leaf(
      field: "version",
      parent: "Redwood",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Redwood<W> = Selection<W, Objects.Redwood>
}
extension Objects {
  public struct RevenueReport {}
}

extension Fields where TypeLock == Objects.RevenueReport {

  public func artist<T>(selection: Selection<T, Objects.Artist>) throws -> T {
    let field = GraphQLField.composite(
      field: "artist",
      parent: "RevenueReport",
      type: "Artist",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "RevenueReport",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func grossRevenue() throws -> Decimal? {
    let field = GraphQLField.leaf(
      field: "grossRevenue",
      parent: "RevenueReport",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Decimal?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func lifetimeEarnings() throws -> Decimal? {
    let field = GraphQLField.leaf(
      field: "lifetimeEarnings",
      parent: "RevenueReport",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Decimal?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func lifetimeUnitSales() throws -> Int {
    let field = GraphQLField.leaf(
      field: "lifetimeUnitSales",
      parent: "RevenueReport",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Int(from: $0) }
    case .selecting:
      return Int.mockValue
    }
  }

  public func premiumPurchases() throws -> Int {
    let field = GraphQLField.leaf(
      field: "premiumPurchases",
      parent: "RevenueReport",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Int(from: $0) }
    case .selecting:
      return Int.mockValue
    }
  }

  public func releases() throws -> [Date] {
    let field = GraphQLField.leaf(
      field: "releases",
      parent: "RevenueReport",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try [Date](from: $0) }
    case .selecting:
      return []
    }
  }

  public func transactions<T>(selection: Selection<T, [Objects.Transaction]>) throws -> T {
    let field = GraphQLField.composite(
      field: "transactions",
      parent: "RevenueReport",
      type: "Transaction",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias RevenueReport<W> = Selection<W, Objects.RevenueReport>
}
extension Objects {
  public struct SearchResult {}
}

extension Fields where TypeLock == Objects.SearchResult {

  public func artistId() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "artistId",
      parent: "SearchResult",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func artistName() throws -> String {
    let field = GraphQLField.leaf(
      field: "artistName",
      parent: "SearchResult",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func label() throws -> String {
    let field = GraphQLField.leaf(
      field: "label",
      parent: "SearchResult",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func rank() throws -> Int {
    let field = GraphQLField.leaf(
      field: "rank",
      parent: "SearchResult",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Int(from: $0) }
    case .selecting:
      return Int.mockValue
    }
  }

  public func songId() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "songId",
      parent: "SearchResult",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func songTitle() throws -> String {
    let field = GraphQLField.leaf(
      field: "songTitle",
      parent: "SearchResult",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias SearchResult<W> = Selection<W, Objects.SearchResult>
}
extension Objects {
  public struct SellingTerms {}
}

extension Fields where TypeLock == Objects.SellingTerms {
  /// What the artist keeps from one song sale, after Apple and MAJR's share.

  public func artistEarningsPerSong() throws -> Decimal {
    let field = GraphQLField.leaf(
      field: "artistEarningsPerSong",
      parent: "SellingTerms",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Decimal(from: $0) }
    case .selecting:
      return Decimal.mockValue
    }
  }
  /// The artist's share of what is left after the payment fee, e.g. 0.8.

  public func artistShare() throws -> Double {
    let field = GraphQLField.leaf(
      field: "artistShare",
      parent: "SellingTerms",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Double(from: $0) }
    case .selecting:
      return Double.mockValue
    }
  }
  /// What fans pay for a paid song.

  public func songPrice() throws -> Decimal {
    let field = GraphQLField.leaf(
      field: "songPrice",
      parent: "SellingTerms",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Decimal(from: $0) }
    case .selecting:
      return Decimal.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias SellingTerms<W> = Selection<W, Objects.SellingTerms>
}
extension Objects {
  public struct Song {}
}

extension Fields where TypeLock == Objects.Song {

  public func adminPosts<T>(selection: Selection<T, [Objects.Post]?>) throws -> T {
    let field = GraphQLField.composite(
      field: "adminPosts",
      parent: "Song",
      type: "Post",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func adminTracks<T>(selection: Selection<T, [Objects.Track]>) throws -> T {
    let field = GraphQLField.composite(
      field: "adminTracks",
      parent: "Song",
      type: "Track",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func artist<T>(selection: Selection<T, Objects.Artist>) throws -> T {
    let field = GraphQLField.composite(
      field: "artist",
      parent: "Song",
      type: "Artist",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func artistId() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "artistId",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  @available(
    *, deprecated,
    message: "This field is no longer supported. Access content fields directly from the Song type."
  )
  public func content<T>(selection: Selection<T, Objects.SongContent?>) throws -> T {
    let field = GraphQLField.composite(
      field: "content",
      parent: "Song",
      type: "SongContent",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func coverImage<T>(selection: Selection<T, Objects.Image?>) throws -> T {
    let field = GraphQLField.composite(
      field: "coverImage",
      parent: "Song",
      type: "Image",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func coverVideo<T>(selection: Selection<T, Objects.Video?>) throws -> T {
    let field = GraphQLField.composite(
      field: "coverVideo",
      parent: "Song",
      type: "Video",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func entitlements<T>(selection: Selection<T, [Objects.Entitlement]>) throws -> T {
    let field = GraphQLField.composite(
      field: "entitlements",
      parent: "Song",
      type: "Entitlement",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func isFollowing() throws -> Bool {
    let field = GraphQLField.leaf(
      field: "isFollowing",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool(from: $0) }
    case .selecting:
      return Bool.mockValue
    }
  }

  public func hasPaidExtras() throws -> Bool {
    let field = GraphQLField.leaf(
      field: "hasPaidExtras",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool(from: $0) }
    case .selecting:
      return Bool.mockValue
    }
  }

  public func isPromoted() throws -> Bool {
    let field = GraphQLField.leaf(
      field: "isPromoted",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool(from: $0) }
    case .selecting:
      return Bool.mockValue
    }
  }

  public func lyrics<T>(selection: Selection<T, [Objects.LyricSection]>) throws -> T {
    let field = GraphQLField.composite(
      field: "lyrics",
      parent: "Song",
      type: "LyricSection",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func lyricsDocument() throws -> String? {
    let field = GraphQLField.leaf(
      field: "lyricsDocument",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func posts<T>(
    limit: OptionalArgument<Int> = .init(), selection: Selection<T, [Objects.Post]>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "posts",
      parent: "Song",
      type: "Post",
      arguments: [Argument(name: "limit", type: "Int", value: limit)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func postsV2<T>(
    after: OptionalArgument<String> = .init(), first: OptionalArgument<Int> = .init(),
    selection: Selection<T, Objects.PostConnection>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "postsV2",
      parent: "Song",
      type: "PostConnection",
      arguments: [
        Argument(name: "after", type: "String", value: after),
        Argument(name: "first", type: "Int", value: first),
      ],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func premiumPosts<T>(
    limit: OptionalArgument<Int> = .init(), selection: Selection<T, [Objects.Post]>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "premiumPosts",
      parent: "Song",
      type: "Post",
      arguments: [Argument(name: "limit", type: "Int", value: limit)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func premiumTracks<T>(
    limit: OptionalArgument<Int> = .init(), selection: Selection<T, [Objects.Track]>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "premiumTracks",
      parent: "Song",
      type: "Track",
      arguments: [Argument(name: "limit", type: "Int", value: limit)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func preview<T>(selection: Selection<T, Objects.SongContent?>) throws -> T {
    let field = GraphQLField.composite(
      field: "preview",
      parent: "Song",
      type: "SongContent",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func price() throws -> Decimal? {
    let field = GraphQLField.leaf(
      field: "price",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Decimal?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func releasedAt() throws -> Date? {
    let field = GraphQLField.leaf(
      field: "releasedAt",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func requiresEntitlement() throws -> Bool {
    let field = GraphQLField.leaf(
      field: "requiresEntitlement",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool(from: $0) }
    case .selecting:
      return Bool.mockValue
    }
  }

  public func slug() throws -> String {
    let field = GraphQLField.leaf(
      field: "slug",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func status() throws -> Enums.SongStatus {
    let field = GraphQLField.leaf(
      field: "status",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Enums.SongStatus(from: $0) }
    case .selecting:
      return Enums.SongStatus.mockValue
    }
  }

  public func tier() throws -> Enums.OfferTier {
    let field = GraphQLField.leaf(
      field: "tier",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Enums.OfferTier(from: $0) }
    case .selecting:
      return Enums.OfferTier.mockValue
    }
  }

  public func title() throws -> String {
    let field = GraphQLField.leaf(
      field: "title",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }
  /// limit bounds the list AFTER tier/entitlement filtering (limit: 3 means "3
  /// tracks you can see"), clamped server-side. Omitted = all, as before.

  public func tracks<T>(
    limit: OptionalArgument<Int> = .init(), selection: Selection<T, [Objects.Track]>
  ) throws -> T {
    let field = GraphQLField.composite(
      field: "tracks",
      parent: "Song",
      type: "Track",
      arguments: [Argument(name: "limit", type: "Int", value: limit)],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func updatedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func uploads<T>(selection: Selection<T, [Objects.Upload]>) throws -> T {
    let field = GraphQLField.composite(
      field: "uploads",
      parent: "Song",
      type: "Upload",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func userHasEntitlement() throws -> Bool? {
    let field = GraphQLField.leaf(
      field: "userHasEntitlement",
      parent: "Song",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool?(from: $0) }
    case .selecting:
      return nil
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Song<W> = Selection<W, Objects.Song>
}
extension Objects {
  public struct SongConnection {}
}

extension Fields where TypeLock == Objects.SongConnection {

  public func edges<T>(selection: Selection<T, [Objects.SongEdge]>) throws -> T {
    let field = GraphQLField.composite(
      field: "edges",
      parent: "SongConnection",
      type: "SongEdge",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func pageInfo<T>(selection: Selection<T, Objects.PageInfo>) throws -> T {
    let field = GraphQLField.composite(
      field: "pageInfo",
      parent: "SongConnection",
      type: "PageInfo",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func totalCount() throws -> Int {
    let field = GraphQLField.leaf(
      field: "totalCount",
      parent: "SongConnection",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Int(from: $0) }
    case .selecting:
      return Int.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias SongConnection<W> = Selection<W, Objects.SongConnection>
}
extension Objects {
  public struct SongContent {}
}

extension Fields where TypeLock == Objects.SongContent {

  public func lyrics<T>(selection: Selection<T, [Objects.LyricSection]>) throws -> T {
    let field = GraphQLField.composite(
      field: "lyrics",
      parent: "SongContent",
      type: "LyricSection",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func posts<T>(selection: Selection<T, [Objects.Post]>) throws -> T {
    let field = GraphQLField.composite(
      field: "posts",
      parent: "SongContent",
      type: "Post",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func premiumPosts<T>(selection: Selection<T, [Objects.Post]>) throws -> T {
    let field = GraphQLField.composite(
      field: "premiumPosts",
      parent: "SongContent",
      type: "Post",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func premiumTracks<T>(selection: Selection<T, [Objects.Track]>) throws -> T {
    let field = GraphQLField.composite(
      field: "premiumTracks",
      parent: "SongContent",
      type: "Track",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func publishedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "publishedAt",
      parent: "SongContent",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func tracks<T>(selection: Selection<T, [Objects.Track]>) throws -> T {
    let field = GraphQLField.composite(
      field: "tracks",
      parent: "SongContent",
      type: "Track",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias SongContent<W> = Selection<W, Objects.SongContent>
}
extension Objects {
  public struct SongEdge {}
}

extension Fields where TypeLock == Objects.SongEdge {

  public func cursor() throws -> String {
    let field = GraphQLField.leaf(
      field: "cursor",
      parent: "SongEdge",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func node<T>(selection: Selection<T, Objects.Song>) throws -> T {
    let field = GraphQLField.composite(
      field: "node",
      parent: "SongEdge",
      type: "Song",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias SongEdge<W> = Selection<W, Objects.SongEdge>
}
extension Objects {
  public struct StripePaymentIntent {}
}

extension Fields where TypeLock == Objects.StripePaymentIntent {

  public func clientSecret() throws -> String {
    let field = GraphQLField.leaf(
      field: "clientSecret",
      parent: "StripePaymentIntent",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func id() throws -> String {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "StripePaymentIntent",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias StripePaymentIntent<W> = Selection<W, Objects.StripePaymentIntent>
}
extension Objects {
  public struct SupportedClient {}
}

extension Fields where TypeLock == Objects.SupportedClient {

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "SupportedClient",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func endpoint() throws -> String {
    let field = GraphQLField.leaf(
      field: "endpoint",
      parent: "SupportedClient",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "SupportedClient",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func updatedAt() throws -> Date? {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "SupportedClient",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func version() throws -> String {
    let field = GraphQLField.leaf(
      field: "version",
      parent: "SupportedClient",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias SupportedClient<W> = Selection<W, Objects.SupportedClient>
}
extension Objects {
  public struct Track {}
}

extension Fields where TypeLock == Objects.Track {

  public func audio<T>(selection: Selection<T, Objects.Audio?>) throws -> T {
    let field = GraphQLField.composite(
      field: "audio",
      parent: "Track",
      type: "Audio",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func caption() throws -> String {
    let field = GraphQLField.leaf(
      field: "caption",
      parent: "Track",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func coverImage<T>(selection: Selection<T, Objects.Image?>) throws -> T {
    let field = GraphQLField.composite(
      field: "coverImage",
      parent: "Track",
      type: "Image",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "Track",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func filename() throws -> String? {
    let field = GraphQLField.leaf(
      field: "filename",
      parent: "Track",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "Track",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func price() throws -> Decimal? {
    let field = GraphQLField.leaf(
      field: "price",
      parent: "Track",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Decimal?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func requiresEntitlement() throws -> Bool {
    let field = GraphQLField.leaf(
      field: "requiresEntitlement",
      parent: "Track",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool(from: $0) }
    case .selecting:
      return Bool.mockValue
    }
  }

  public func song<T>(selection: Selection<T, Objects.Song?>) throws -> T {
    let field = GraphQLField.composite(
      field: "song",
      parent: "Track",
      type: "Song",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func sortOrder() throws -> Int? {
    let field = GraphQLField.leaf(
      field: "sortOrder",
      parent: "Track",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Int?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func tier() throws -> Enums.OfferTier {
    let field = GraphQLField.leaf(
      field: "tier",
      parent: "Track",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Enums.OfferTier(from: $0) }
    case .selecting:
      return Enums.OfferTier.mockValue
    }
  }

  public func title() throws -> String {
    let field = GraphQLField.leaf(
      field: "title",
      parent: "Track",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func type() throws -> Enums.TrackType {
    let field = GraphQLField.leaf(
      field: "type",
      parent: "Track",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Enums.TrackType(from: $0) }
    case .selecting:
      return Enums.TrackType.mockValue
    }
  }

  public func updatedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "Track",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func userHasEntitlement() throws -> Bool? {
    let field = GraphQLField.leaf(
      field: "userHasEntitlement",
      parent: "Track",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Bool?(from: $0) }
    case .selecting:
      return nil
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Track<W> = Selection<W, Objects.Track>
}
extension Objects {
  public struct Transaction {}
}

extension Fields where TypeLock == Objects.Transaction {

  public func amount() throws -> Decimal {
    let field = GraphQLField.leaf(
      field: "amount",
      parent: "Transaction",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Decimal(from: $0) }
    case .selecting:
      return Decimal.mockValue
    }
  }

  public func appStoreTransaction() throws -> String? {
    let field = GraphQLField.leaf(
      field: "appStoreTransaction",
      parent: "Transaction",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "Transaction",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "Transaction",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func post<T>(selection: Selection<T, Objects.Post?>) throws -> T {
    let field = GraphQLField.composite(
      field: "post",
      parent: "Transaction",
      type: "Post",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func postId() throws -> UUID? {
    let field = GraphQLField.leaf(
      field: "postId",
      parent: "Transaction",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func song<T>(selection: Selection<T, Objects.Song?>) throws -> T {
    let field = GraphQLField.composite(
      field: "song",
      parent: "Transaction",
      type: "Song",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func songId() throws -> UUID? {
    let field = GraphQLField.leaf(
      field: "songId",
      parent: "Transaction",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func status() throws -> Enums.TransactionStatus {
    let field = GraphQLField.leaf(
      field: "status",
      parent: "Transaction",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Enums.TransactionStatus(from: $0) }
    case .selecting:
      return Enums.TransactionStatus.mockValue
    }
  }

  public func track<T>(selection: Selection<T, Objects.Track?>) throws -> T {
    let field = GraphQLField.composite(
      field: "track",
      parent: "Transaction",
      type: "Track",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func trackId() throws -> UUID? {
    let field = GraphQLField.leaf(
      field: "trackId",
      parent: "Transaction",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func updatedAt() throws -> Date? {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "Transaction",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func user<T>(selection: Selection<T, Objects.User>) throws -> T {
    let field = GraphQLField.composite(
      field: "user",
      parent: "Transaction",
      type: "User",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func userId() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "userId",
      parent: "Transaction",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Transaction<W> = Selection<W, Objects.Transaction>
}
extension Objects {
  public struct Upload {}
}

extension Fields where TypeLock == Objects.Upload {

  public func contentType() throws -> String {
    let field = GraphQLField.leaf(
      field: "contentType",
      parent: "Upload",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "Upload",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func error() throws -> String? {
    let field = GraphQLField.leaf(
      field: "error",
      parent: "Upload",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func fileExtension() throws -> String {
    let field = GraphQLField.leaf(
      field: "fileExtension",
      parent: "Upload",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func filename() throws -> String {
    let field = GraphQLField.leaf(
      field: "filename",
      parent: "Upload",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "Upload",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func sourcePath() throws -> String {
    let field = GraphQLField.leaf(
      field: "sourcePath",
      parent: "Upload",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func status() throws -> Enums.UploadStatus {
    let field = GraphQLField.leaf(
      field: "status",
      parent: "Upload",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Enums.UploadStatus(from: $0) }
    case .selecting:
      return Enums.UploadStatus.mockValue
    }
  }

  public func updatedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "Upload",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func uploadUrl() throws -> String {
    let field = GraphQLField.leaf(
      field: "uploadUrl",
      parent: "Upload",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func user<T>(selection: Selection<T, Objects.User?>) throws -> T {
    let field = GraphQLField.composite(
      field: "user",
      parent: "Upload",
      type: "User",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Upload<W> = Selection<W, Objects.Upload>
}
extension Objects {
  public struct User {}
}

extension Fields where TypeLock == Objects.User {

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "User",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func email() throws -> String? {
    let field = GraphQLField.leaf(
      field: "email",
      parent: "User",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func entitlements<T>(selection: Selection<T, [Objects.Entitlement]>) throws -> T {
    let field = GraphQLField.composite(
      field: "entitlements",
      parent: "User",
      type: "Entitlement",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func fanProfile<T>(selection: Selection<T, Objects.FanProfile?>) throws -> T {
    let field = GraphQLField.composite(
      field: "fanProfile",
      parent: "User",
      type: "FanProfile",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "User",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func lastSeenAt() throws -> Date? {
    let field = GraphQLField.leaf(
      field: "lastSeenAt",
      parent: "User",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func memberOf<T>(selection: Selection<T, [Objects.Artist]>) throws -> T {
    let field = GraphQLField.composite(
      field: "memberOf",
      parent: "User",
      type: "Artist",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func phone() throws -> String? {
    let field = GraphQLField.leaf(
      field: "phone",
      parent: "User",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func roles() throws -> Enums.UserRole? {
    let field = GraphQLField.leaf(
      field: "roles",
      parent: "User",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Enums.UserRole?(from: $0) }
    case .selecting:
      return nil
    }
  }

  public func updatedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "User",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias User<W> = Selection<W, Objects.User>
}
extension Objects {
  public struct Video {}
}

extension Fields where TypeLock == Objects.Video {

  public func aspectRatio() throws -> Double {
    let field = GraphQLField.leaf(
      field: "aspectRatio",
      parent: "Video",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Double(from: $0) }
    case .selecting:
      return Double.mockValue
    }
  }

  public func createdAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "createdAt",
      parent: "Video",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }

  public func duration() throws -> Int {
    let field = GraphQLField.leaf(
      field: "duration",
      parent: "Video",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Int(from: $0) }
    case .selecting:
      return Int.mockValue
    }
  }

  public func id() throws -> UUID {
    let field = GraphQLField.leaf(
      field: "id",
      parent: "Video",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try UUID(from: $0) }
    case .selecting:
      return UUID.mockValue
    }
  }

  public func path() throws -> String {
    let field = GraphQLField.leaf(
      field: "path",
      parent: "Video",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try String(from: $0) }
    case .selecting:
      return String.mockValue
    }
  }

  public func poster<T>(selection: Selection<T, Objects.Image>) throws -> T {
    let field = GraphQLField.composite(
      field: "poster",
      parent: "Video",
      type: "Image",
      arguments: [],
      selection: selection.__selection()
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try selection.__decode(data: $0) }
    case .selecting:
      return try selection.__mock()
    }
  }

  public func updatedAt() throws -> Date {
    let field = GraphQLField.leaf(
      field: "updatedAt",
      parent: "Video",
      arguments: []
    )
    self.__select(field)

    switch self.__state {
    case .decoding:
      return try self.__decode(field: field.alias!) { try Date(from: $0) }
    case .selecting:
      return Date.mockValue
    }
  }
}
extension Selection where T == Never, TypeLock == Never {
  public typealias Video<W> = Selection<W, Objects.Video>
}
extension Objects.AccountDeletionRequest {

  public static func createdAt() -> Selection<Date, Objects.AccountDeletionRequest> {
    Selection<Date, Objects.AccountDeletionRequest> {
      try $0.createdAt()
    }
  }

  public static func id() -> Selection<UUID, Objects.AccountDeletionRequest> {
    Selection<UUID, Objects.AccountDeletionRequest> {
      try $0.id()
    }
  }

  public static func updatedAt() -> Selection<Date?, Objects.AccountDeletionRequest> {
    Selection<Date?, Objects.AccountDeletionRequest> {
      try $0.updatedAt()
    }
  }

  public static func userId() -> Selection<String, Objects.AccountDeletionRequest> {
    Selection<String, Objects.AccountDeletionRequest> {
      try $0.userId()
    }
  }
}
extension Objects.AdminGetArtist {

  public static func artist<T>(selection: Selection<T, Objects.Artist>) -> Selection<
    T, Objects.AdminGetArtist
  > {
    Selection<T, Objects.AdminGetArtist> {
      try $0.artist(selection: selection)
    }
  }

  public static func currentUserRole() -> Selection<String, Objects.AdminGetArtist> {
    Selection<String, Objects.AdminGetArtist> {
      try $0.currentUserRole()
    }
  }
}
extension Objects.Artist {

  public static func commerceEnabled() -> Selection<Bool?, Objects.Artist> {
    Selection<Bool?, Objects.Artist> {
      try $0.commerceEnabled()
    }
  }

  public static func contact<T>(selection: Selection<T, Objects.Contact?>) -> Selection<
    T, Objects.Artist
  > {
    Selection<T, Objects.Artist> {
      try $0.contact(selection: selection)
    }
  }

  public static func coverImage<T>(selection: Selection<T, Objects.Image?>) -> Selection<
    T, Objects.Artist
  > {
    Selection<T, Objects.Artist> {
      try $0.coverImage(selection: selection)
    }
  }

  public static func coverVideo<T>(selection: Selection<T, Objects.Video?>) -> Selection<
    T, Objects.Artist
  > {
    Selection<T, Objects.Artist> {
      try $0.coverVideo(selection: selection)
    }
  }

  public static func createdAt() -> Selection<Date, Objects.Artist> {
    Selection<Date, Objects.Artist> {
      try $0.createdAt()
    }
  }

  public static func feed<T>(
    after: OptionalArgument<String> = .init(), first: OptionalArgument<Int> = .init(),
    selection: Selection<T, Objects.ProjectFeedEventConnection>
  ) -> Selection<T, Objects.Artist> {
    Selection<T, Objects.Artist> {
      try $0.feed(after: after, first: first, selection: selection)
    }
  }

  public static func id() -> Selection<UUID, Objects.Artist> {
    Selection<UUID, Objects.Artist> {
      try $0.id()
    }
  }

  public static func isFollowing() -> Selection<Bool, Objects.Artist> {
    Selection<Bool, Objects.Artist> {
      try $0.isFollowing()
    }
  }

  public static func isPublished() -> Selection<Bool, Objects.Artist> {
    Selection<Bool, Objects.Artist> {
      try $0.isPublished()
    }
  }

  public static func members<T>(selection: Selection<T, [Objects.User?]?>) -> Selection<
    T, Objects.Artist
  > {
    Selection<T, Objects.Artist> {
      try $0.members(selection: selection)
    }
  }

  public static func name() -> Selection<String, Objects.Artist> {
    Selection<String, Objects.Artist> {
      try $0.name()
    }
  }

  public static func slug() -> Selection<String, Objects.Artist> {
    Selection<String, Objects.Artist> {
      try $0.slug()
    }
  }

  public static func songs<T>(
    limit: OptionalArgument<Int> = .init(), slug: OptionalArgument<String> = .init(),
    selection: Selection<T, [Objects.Song]>
  ) -> Selection<T, Objects.Artist> {
    Selection<T, Objects.Artist> {
      try $0.songs(limit: limit, slug: slug, selection: selection)
    }
  }

  public static func songsV2<T>(
    after: OptionalArgument<String> = .init(), first: OptionalArgument<Int> = .init(),
    selection: Selection<T, Objects.SongConnection>
  ) -> Selection<T, Objects.Artist> {
    Selection<T, Objects.Artist> {
      try $0.songsV2(after: after, first: first, selection: selection)
    }
  }

  public static func storeUrl() -> Selection<String?, Objects.Artist> {
    Selection<String?, Objects.Artist> {
      try $0.storeUrl()
    }
  }

  public static func updatedAt() -> Selection<Date, Objects.Artist> {
    Selection<Date, Objects.Artist> {
      try $0.updatedAt()
    }
  }
}
extension Objects.ArtistConnection {

  public static func edges<T>(selection: Selection<T, [Objects.ArtistEdge]>) -> Selection<
    T, Objects.ArtistConnection
  > {
    Selection<T, Objects.ArtistConnection> {
      try $0.edges(selection: selection)
    }
  }

  public static func pageInfo<T>(selection: Selection<T, Objects.PageInfo>) -> Selection<
    T, Objects.ArtistConnection
  > {
    Selection<T, Objects.ArtistConnection> {
      try $0.pageInfo(selection: selection)
    }
  }

  public static func totalCount() -> Selection<Int, Objects.ArtistConnection> {
    Selection<Int, Objects.ArtistConnection> {
      try $0.totalCount()
    }
  }
}
extension Objects.ArtistEdge {

  public static func cursor() -> Selection<String, Objects.ArtistEdge> {
    Selection<String, Objects.ArtistEdge> {
      try $0.cursor()
    }
  }

  public static func node<T>(selection: Selection<T, Objects.Artist>) -> Selection<
    T, Objects.ArtistEdge
  > {
    Selection<T, Objects.ArtistEdge> {
      try $0.node(selection: selection)
    }
  }
}
extension Objects.Audio {

  public static func createdAt() -> Selection<Date, Objects.Audio> {
    Selection<Date, Objects.Audio> {
      try $0.createdAt()
    }
  }

  public static func duration() -> Selection<Int, Objects.Audio> {
    Selection<Int, Objects.Audio> {
      try $0.duration()
    }
  }

  public static func id() -> Selection<UUID, Objects.Audio> {
    Selection<UUID, Objects.Audio> {
      try $0.id()
    }
  }

  public static func path() -> Selection<String, Objects.Audio> {
    Selection<String, Objects.Audio> {
      try $0.path()
    }
  }

  public static func updatedAt() -> Selection<Date, Objects.Audio> {
    Selection<Date, Objects.Audio> {
      try $0.updatedAt()
    }
  }
}
extension Objects.CheckoutSession {

  public static func clientSecret() -> Selection<String, Objects.CheckoutSession> {
    Selection<String, Objects.CheckoutSession> {
      try $0.clientSecret()
    }
  }

  public static func id() -> Selection<String, Objects.CheckoutSession> {
    Selection<String, Objects.CheckoutSession> {
      try $0.id()
    }
  }

  public static func paymentStatus() -> Selection<Enums.PaymentStatus, Objects.CheckoutSession> {
    Selection<Enums.PaymentStatus, Objects.CheckoutSession> {
      try $0.paymentStatus()
    }
  }

  public static func status() -> Selection<Enums.SessionStatus, Objects.CheckoutSession> {
    Selection<Enums.SessionStatus, Objects.CheckoutSession> {
      try $0.status()
    }
  }
}
extension Objects.ClientVersionPolicyResult {
  /// Set when status is UPGRADE_REQUIRED.

  public static func cause() -> Selection<
    Enums.ClientVersionUpgradeCause?, Objects.ClientVersionPolicyResult
  > {
    Selection<Enums.ClientVersionUpgradeCause?, Objects.ClientVersionPolicyResult> {
      try $0.cause()
    }
  }
  /// Lowest allowed version; set when cause is BELOW_MINIMUM.

  public static func minimumVersion() -> Selection<String?, Objects.ClientVersionPolicyResult> {
    Selection<String?, Objects.ClientVersionPolicyResult> {
      try $0.minimumVersion()
    }
  }

  public static func status() -> Selection<
    Enums.ClientVersionStatus, Objects.ClientVersionPolicyResult
  > {
    Selection<Enums.ClientVersionStatus, Objects.ClientVersionPolicyResult> {
      try $0.status()
    }
  }
}
extension Objects.Commentary {

  public static func audio<T>(selection: Selection<T, [Objects.Audio]>) -> Selection<
    T, Objects.Commentary
  > {
    Selection<T, Objects.Commentary> {
      try $0.audio(selection: selection)
    }
  }

  public static func createdAt() -> Selection<Date, Objects.Commentary> {
    Selection<Date, Objects.Commentary> {
      try $0.createdAt()
    }
  }

  public static func id() -> Selection<UUID, Objects.Commentary> {
    Selection<UUID, Objects.Commentary> {
      try $0.id()
    }
  }

  public static func length() -> Selection<Int, Objects.Commentary> {
    Selection<Int, Objects.Commentary> {
      try $0.length()
    }
  }

  public static func start() -> Selection<Int, Objects.Commentary> {
    Selection<Int, Objects.Commentary> {
      try $0.start()
    }
  }

  public static func text() -> Selection<String, Objects.Commentary> {
    Selection<String, Objects.Commentary> {
      try $0.text()
    }
  }

  public static func updatedAt() -> Selection<Date, Objects.Commentary> {
    Selection<Date, Objects.Commentary> {
      try $0.updatedAt()
    }
  }
}
extension Objects.Contact {

  public static func birthday() -> Selection<AnyCodable?, Objects.Contact> {
    Selection<AnyCodable?, Objects.Contact> {
      try $0.birthday()
    }
  }

  public static func city() -> Selection<String?, Objects.Contact> {
    Selection<String?, Objects.Contact> {
      try $0.city()
    }
  }

  public static func company() -> Selection<String?, Objects.Contact> {
    Selection<String?, Objects.Contact> {
      try $0.company()
    }
  }

  public static func country() -> Selection<String?, Objects.Contact> {
    Selection<String?, Objects.Contact> {
      try $0.country()
    }
  }

  public static func createdAt() -> Selection<Date, Objects.Contact> {
    Selection<Date, Objects.Contact> {
      try $0.createdAt()
    }
  }

  public static func email() -> Selection<String?, Objects.Contact> {
    Selection<String?, Objects.Contact> {
      try $0.email()
    }
  }

  public static func firstName() -> Selection<String?, Objects.Contact> {
    Selection<String?, Objects.Contact> {
      try $0.firstName()
    }
  }

  public static func id() -> Selection<UUID, Objects.Contact> {
    Selection<UUID, Objects.Contact> {
      try $0.id()
    }
  }

  public static func lastName() -> Selection<String?, Objects.Contact> {
    Selection<String?, Objects.Contact> {
      try $0.lastName()
    }
  }

  public static func phone() -> Selection<String?, Objects.Contact> {
    Selection<String?, Objects.Contact> {
      try $0.phone()
    }
  }

  public static func state() -> Selection<String?, Objects.Contact> {
    Selection<String?, Objects.Contact> {
      try $0.state()
    }
  }

  public static func street() -> Selection<String?, Objects.Contact> {
    Selection<String?, Objects.Contact> {
      try $0.street()
    }
  }

  public static func street2() -> Selection<String?, Objects.Contact> {
    Selection<String?, Objects.Contact> {
      try $0.street2()
    }
  }

  public static func title() -> Selection<String?, Objects.Contact> {
    Selection<String?, Objects.Contact> {
      try $0.title()
    }
  }

  public static func type() -> Selection<Enums.ContactType?, Objects.Contact> {
    Selection<Enums.ContactType?, Objects.Contact> {
      try $0.type()
    }
  }

  public static func updatedAt() -> Selection<Date, Objects.Contact> {
    Selection<Date, Objects.Contact> {
      try $0.updatedAt()
    }
  }

  public static func zip() -> Selection<String?, Objects.Contact> {
    Selection<String?, Objects.Contact> {
      try $0.zip()
    }
  }
}
extension Objects.DeviceToken {

  public static func createdAt() -> Selection<Date, Objects.DeviceToken> {
    Selection<Date, Objects.DeviceToken> {
      try $0.createdAt()
    }
  }

  public static func id() -> Selection<UUID, Objects.DeviceToken> {
    Selection<UUID, Objects.DeviceToken> {
      try $0.id()
    }
  }

  public static func token() -> Selection<String, Objects.DeviceToken> {
    Selection<String, Objects.DeviceToken> {
      try $0.token()
    }
  }

  public static func updatedAt() -> Selection<Date, Objects.DeviceToken> {
    Selection<Date, Objects.DeviceToken> {
      try $0.updatedAt()
    }
  }

  public static func userId() -> Selection<String, Objects.DeviceToken> {
    Selection<String, Objects.DeviceToken> {
      try $0.userId()
    }
  }
}
extension Objects.Entitlement {

  public static func createdAt() -> Selection<Date, Objects.Entitlement> {
    Selection<Date, Objects.Entitlement> {
      try $0.createdAt()
    }
  }

  public static func id() -> Selection<UUID, Objects.Entitlement> {
    Selection<UUID, Objects.Entitlement> {
      try $0.id()
    }
  }

  public static func post<T>(selection: Selection<T, Objects.Post?>) -> Selection<
    T, Objects.Entitlement
  > {
    Selection<T, Objects.Entitlement> {
      try $0.post(selection: selection)
    }
  }

  public static func postId() -> Selection<UUID?, Objects.Entitlement> {
    Selection<UUID?, Objects.Entitlement> {
      try $0.postId()
    }
  }

  public static func song<T>(selection: Selection<T, Objects.Song?>) -> Selection<
    T, Objects.Entitlement
  > {
    Selection<T, Objects.Entitlement> {
      try $0.song(selection: selection)
    }
  }

  public static func songId() -> Selection<UUID?, Objects.Entitlement> {
    Selection<UUID?, Objects.Entitlement> {
      try $0.songId()
    }
  }

  public static func track<T>(selection: Selection<T, Objects.Track?>) -> Selection<
    T, Objects.Entitlement
  > {
    Selection<T, Objects.Entitlement> {
      try $0.track(selection: selection)
    }
  }

  public static func trackId() -> Selection<UUID?, Objects.Entitlement> {
    Selection<UUID?, Objects.Entitlement> {
      try $0.trackId()
    }
  }

  public static func transaction<T>(selection: Selection<T, Objects.Transaction?>) -> Selection<
    T, Objects.Entitlement
  > {
    Selection<T, Objects.Entitlement> {
      try $0.transaction(selection: selection)
    }
  }

  public static func transactionId() -> Selection<String?, Objects.Entitlement> {
    Selection<String?, Objects.Entitlement> {
      try $0.transactionId()
    }
  }

  public static func updatedAt() -> Selection<Date?, Objects.Entitlement> {
    Selection<Date?, Objects.Entitlement> {
      try $0.updatedAt()
    }
  }

  public static func user<T>(selection: Selection<T, Objects.User>) -> Selection<
    T, Objects.Entitlement
  > {
    Selection<T, Objects.Entitlement> {
      try $0.user(selection: selection)
    }
  }

  public static func userId() -> Selection<String, Objects.Entitlement> {
    Selection<String, Objects.Entitlement> {
      try $0.userId()
    }
  }
}
extension Objects.FanProfile {

  public static func birthday() -> Selection<Date?, Objects.FanProfile> {
    Selection<Date?, Objects.FanProfile> {
      try $0.birthday()
    }
  }

  public static func email() -> Selection<String?, Objects.FanProfile> {
    Selection<String?, Objects.FanProfile> {
      try $0.email()
    }
  }

  public static func followingArtists<T>(selection: Selection<T, [Objects.Artist]>) -> Selection<
    T, Objects.FanProfile
  > {
    Selection<T, Objects.FanProfile> {
      try $0.followingArtists(selection: selection)
    }
  }

  public static func followingSongs<T>(selection: Selection<T, [Objects.Song]>) -> Selection<
    T, Objects.FanProfile
  > {
    Selection<T, Objects.FanProfile> {
      try $0.followingSongs(selection: selection)
    }
  }

  public static func id() -> Selection<UUID, Objects.FanProfile> {
    Selection<UUID, Objects.FanProfile> {
      try $0.id()
    }
  }

  public static func location() -> Selection<String?, Objects.FanProfile> {
    Selection<String?, Objects.FanProfile> {
      try $0.location()
    }
  }

  public static func phone() -> Selection<String?, Objects.FanProfile> {
    Selection<String?, Objects.FanProfile> {
      try $0.phone()
    }
  }

  public static func userId() -> Selection<String, Objects.FanProfile> {
    Selection<String, Objects.FanProfile> {
      try $0.userId()
    }
  }
}
extension Objects.Image {

  public static func aspectRatio() -> Selection<Double, Objects.Image> {
    Selection<Double, Objects.Image> {
      try $0.aspectRatio()
    }
  }

  public static func createdAt() -> Selection<Date, Objects.Image> {
    Selection<Date, Objects.Image> {
      try $0.createdAt()
    }
  }

  public static func id() -> Selection<UUID, Objects.Image> {
    Selection<UUID, Objects.Image> {
      try $0.id()
    }
  }

  public static func path() -> Selection<String, Objects.Image> {
    Selection<String, Objects.Image> {
      try $0.path()
    }
  }

  public static func updatedAt() -> Selection<Date, Objects.Image> {
    Selection<Date, Objects.Image> {
      try $0.updatedAt()
    }
  }
}
extension Objects.LyricSection {

  public static func commentary<T>(selection: Selection<T, [Objects.Commentary]>) -> Selection<
    T, Objects.LyricSection
  > {
    Selection<T, Objects.LyricSection> {
      try $0.commentary(selection: selection)
    }
  }

  public static func createdAt() -> Selection<Date, Objects.LyricSection> {
    Selection<Date, Objects.LyricSection> {
      try $0.createdAt()
    }
  }

  public static func id() -> Selection<UUID, Objects.LyricSection> {
    Selection<UUID, Objects.LyricSection> {
      try $0.id()
    }
  }

  public static func sortOrder() -> Selection<Int, Objects.LyricSection> {
    Selection<Int, Objects.LyricSection> {
      try $0.sortOrder()
    }
  }

  public static func text() -> Selection<String, Objects.LyricSection> {
    Selection<String, Objects.LyricSection> {
      try $0.text()
    }
  }

  public static func type() -> Selection<Enums.LyricSectionType, Objects.LyricSection> {
    Selection<Enums.LyricSectionType, Objects.LyricSection> {
      try $0.type()
    }
  }

  public static func updatedAt() -> Selection<Date, Objects.LyricSection> {
    Selection<Date, Objects.LyricSection> {
      try $0.updatedAt()
    }
  }
}
extension Objects.Mutation {
  /// Elevates the calling account to ARTIST by provisioning its artist. The
  /// verified phone comes from the session (stamped from the identity claim at
  /// provisioning), never from the input.

  public static func completeArtistSignup<T>(
    input: InputObjects.CompleteArtistSignupInput, selection: Selection<T, Objects.User>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.completeArtistSignup(input: input, selection: selection)
    }
  }

  public static func completeCheckoutSession(id: String) -> Selection<Bool?, Objects.Mutation> {
    Selection<Bool?, Objects.Mutation> {
      try $0.completeCheckoutSession(id: id)
    }
  }

  public static func completeTransaction<T>(
    id: UUID, input: InputObjects.CompleteTransactionInput,
    selection: Selection<T, Objects.Transaction>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.completeTransaction(id: id, input: input, selection: selection)
    }
  }

  public static func createAccountDeletionRequest<T>(
    selection: Selection<T, Objects.AccountDeletionRequest>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.createAccountDeletionRequest(selection: selection)
    }
  }

  public static func createArtist<T>(
    input: InputObjects.CreateArtistInput, selection: Selection<T, Objects.Artist>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.createArtist(input: input, selection: selection)
    }
  }

  public static func createCheckoutSession<T>(
    input: InputObjects.CreateCheckoutSessionInput, selection: Selection<T, Objects.CheckoutSession>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.createCheckoutSession(input: input, selection: selection)
    }
  }

  public static func createPost<T>(
    artistId: OptionalArgument<UUID> = .init(), input: InputObjects.CreatePostInput,
    songId: OptionalArgument<UUID> = .init(), songSlug: OptionalArgument<String> = .init(),
    selection: Selection<T, Objects.Post>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.createPost(
        artistId: artistId, input: input, songId: songId, songSlug: songSlug, selection: selection)
    }
  }

  public static func createSong<T>(
    artistId: OptionalArgument<UUID> = .init(), artistSlug: OptionalArgument<String> = .init(),
    input: InputObjects.SongInput, selection: Selection<T, Objects.Song>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.createSong(
        artistId: artistId, artistSlug: artistSlug, input: input, selection: selection)
    }
  }

  public static func createTrack<T>(
    input: InputObjects.CreateTrackInput, songId: OptionalArgument<UUID> = .init(),
    songSlug: OptionalArgument<String> = .init(), selection: Selection<T, Objects.Track>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.createTrack(input: input, songId: songId, songSlug: songSlug, selection: selection)
    }
  }

  public static func createTransaction<T>(
    input: InputObjects.CreateTransactionInput, selection: Selection<T, Objects.Transaction>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.createTransaction(input: input, selection: selection)
    }
  }

  public static func createTransactionPaymentIntent<T>(
    transactionId: UUID, selection: Selection<T, Objects.StripePaymentIntent>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.createTransactionPaymentIntent(transactionId: transactionId, selection: selection)
    }
  }

  public static func createUploads<T>(
    input: [InputObjects.UploadInput], selection: Selection<T, [Objects.Upload]>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.createUploads(input: input, selection: selection)
    }
  }

  public static func deleteArtist(id: UUID) -> Selection<Bool?, Objects.Mutation> {
    Selection<Bool?, Objects.Mutation> {
      try $0.deleteArtist(id: id)
    }
  }

  public static func deletePost(id: UUID) -> Selection<Bool?, Objects.Mutation> {
    Selection<Bool?, Objects.Mutation> {
      try $0.deletePost(id: id)
    }
  }

  public static func deleteSong(id: UUID) -> Selection<Bool?, Objects.Mutation> {
    Selection<Bool?, Objects.Mutation> {
      try $0.deleteSong(id: id)
    }
  }

  public static func deleteTrack(id: UUID) -> Selection<Bool?, Objects.Mutation> {
    Selection<Bool?, Objects.Mutation> {
      try $0.deleteTrack(id: id)
    }
  }

  public static func deleteUpload(id: UUID) -> Selection<Bool?, Objects.Mutation> {
    Selection<Bool?, Objects.Mutation> {
      try $0.deleteUpload(id: id)
    }
  }

  public static func deleteUser(id: UUID) -> Selection<Bool?, Objects.Mutation> {
    Selection<Bool?, Objects.Mutation> {
      try $0.deleteUser(id: id)
    }
  }

  public static func followArtist<T>(artistId: UUID, selection: Selection<T, Objects.FanProfile>)
    -> Selection<T, Objects.Mutation>
  {
    Selection<T, Objects.Mutation> {
      try $0.followArtist(artistId: artistId, selection: selection)
    }
  }

  public static func followSong<T>(songId: UUID, selection: Selection<T, Objects.FanProfile>)
    -> Selection<T, Objects.Mutation>
  {
    Selection<T, Objects.Mutation> {
      try $0.followSong(songId: songId, selection: selection)
    }
  }

  public static func grantEntitlement<T>(
    input: InputObjects.GrantEntitlementInput, selection: Selection<T, Objects.Entitlement>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.grantEntitlement(input: input, selection: selection)
    }
  }

  public static func importSong(input: String) -> Selection<String, Objects.Mutation> {
    Selection<String, Objects.Mutation> {
      try $0.importSong(input: input)
    }
  }

  public static func publishSong(id: UUID, publishedAt: OptionalArgument<Date> = .init())
    -> Selection<String, Objects.Mutation>
  {
    Selection<String, Objects.Mutation> {
      try $0.publishSong(id: id, publishedAt: publishedAt)
    }
  }

  public static func revokeEntitlement<T>(id: UUID, selection: Selection<T, Objects.Entitlement>)
    -> Selection<T, Objects.Mutation>
  {
    Selection<T, Objects.Mutation> {
      try $0.revokeEntitlement(id: id, selection: selection)
    }
  }

  public static func setCoverMedia<T>(
    input: InputObjects.SetCoverMediaInput, songId: UUID, selection: Selection<T, Objects.Song>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.setCoverMedia(input: input, songId: songId, selection: selection)
    }
  }

  public static func setProfileMedia<T>(
    id: OptionalArgument<UUID> = .init(), input: InputObjects.SetProfileMediaInput,
    slug: OptionalArgument<String> = .init(), selection: Selection<T, Objects.Artist>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.setProfileMedia(id: id, input: input, slug: slug, selection: selection)
    }
  }

  public static func unfollowArtist<T>(artistId: UUID, selection: Selection<T, Objects.FanProfile>)
    -> Selection<T, Objects.Mutation>
  {
    Selection<T, Objects.Mutation> {
      try $0.unfollowArtist(artistId: artistId, selection: selection)
    }
  }

  public static func unfollowSong<T>(songId: UUID, selection: Selection<T, Objects.FanProfile>)
    -> Selection<T, Objects.Mutation>
  {
    Selection<T, Objects.Mutation> {
      try $0.unfollowSong(songId: songId, selection: selection)
    }
  }

  public static func updateArtist<T>(
    id: UUID, input: InputObjects.UpdateArtistInput, selection: Selection<T, Objects.Artist>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.updateArtist(id: id, input: input, selection: selection)
    }
  }

  public static func updateContact<T>(
    id: UUID, input: InputObjects.ContactInput, selection: Selection<T, Objects.Contact>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.updateContact(id: id, input: input, selection: selection)
    }
  }

  public static func updateDeviceToken<T>(
    token: String, selection: Selection<T, Objects.DeviceToken>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.updateDeviceToken(token: token, selection: selection)
    }
  }

  public static func updateFanProfile<T>(
    input: InputObjects.UpdateFanProfileInput, userId: String,
    selection: Selection<T, Objects.FanProfile>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.updateFanProfile(input: input, userId: userId, selection: selection)
    }
  }

  public static func updateLyrics(input: String, songId: UUID) -> Selection<
    String, Objects.Mutation
  > {
    Selection<String, Objects.Mutation> {
      try $0.updateLyrics(input: input, songId: songId)
    }
  }

  public static func updatePost<T>(
    id: UUID, input: InputObjects.UpdatePostInput, selection: Selection<T, Objects.Post>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.updatePost(id: id, input: input, selection: selection)
    }
  }

  public static func updateSong<T>(
    id: UUID, input: InputObjects.UpdateSongInput, selection: Selection<T, Objects.Song>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.updateSong(id: id, input: input, selection: selection)
    }
  }

  public static func updateTrack<T>(
    id: UUID, input: InputObjects.UpdateTrackInput, selection: Selection<T, Objects.Track>
  ) -> Selection<T, Objects.Mutation> {
    Selection<T, Objects.Mutation> {
      try $0.updateTrack(id: id, input: input, selection: selection)
    }
  }
}
extension Objects.PageInfo {

  public static func endCursor() -> Selection<String?, Objects.PageInfo> {
    Selection<String?, Objects.PageInfo> {
      try $0.endCursor()
    }
  }

  public static func hasNextPage() -> Selection<Bool, Objects.PageInfo> {
    Selection<Bool, Objects.PageInfo> {
      try $0.hasNextPage()
    }
  }
}
extension Objects.Post {

  public static func artist<T>(selection: Selection<T, Objects.Artist?>) -> Selection<
    T, Objects.Post
  > {
    Selection<T, Objects.Post> {
      try $0.artist(selection: selection)
    }
  }

  public static func caption() -> Selection<String, Objects.Post> {
    Selection<String, Objects.Post> {
      try $0.caption()
    }
  }

  public static func createdAt() -> Selection<Date, Objects.Post> {
    Selection<Date, Objects.Post> {
      try $0.createdAt()
    }
  }

  public static func id() -> Selection<UUID, Objects.Post> {
    Selection<UUID, Objects.Post> {
      try $0.id()
    }
  }

  @available(
    *, deprecated, message: "Posts can now contain multiple images. Use images field instead."
  )
  public static func image<T>(selection: Selection<T, Objects.Image?>) -> Selection<T, Objects.Post>
  {
    Selection<T, Objects.Post> {
      try $0.image(selection: selection)
    }
  }

  public static func images<T>(selection: Selection<T, [Objects.Image]>) -> Selection<
    T, Objects.Post
  > {
    Selection<T, Objects.Post> {
      try $0.images(selection: selection)
    }
  }

  public static func price() -> Selection<Decimal?, Objects.Post> {
    Selection<Decimal?, Objects.Post> {
      try $0.price()
    }
  }

  public static func requiresEntitlement() -> Selection<Bool, Objects.Post> {
    Selection<Bool, Objects.Post> {
      try $0.requiresEntitlement()
    }
  }

  public static func song<T>(selection: Selection<T, Objects.Song>) -> Selection<T, Objects.Post> {
    Selection<T, Objects.Post> {
      try $0.song(selection: selection)
    }
  }

  public static func takenAt() -> Selection<Date?, Objects.Post> {
    Selection<Date?, Objects.Post> {
      try $0.takenAt()
    }
  }

  public static func tier() -> Selection<Enums.OfferTier, Objects.Post> {
    Selection<Enums.OfferTier, Objects.Post> {
      try $0.tier()
    }
  }

  public static func title() -> Selection<String, Objects.Post> {
    Selection<String, Objects.Post> {
      try $0.title()
    }
  }

  public static func updatedAt() -> Selection<Date, Objects.Post> {
    Selection<Date, Objects.Post> {
      try $0.updatedAt()
    }
  }

  public static func userHasEntitlement() -> Selection<Bool?, Objects.Post> {
    Selection<Bool?, Objects.Post> {
      try $0.userHasEntitlement()
    }
  }

  @available(
    *, deprecated, message: "Posts can now contain multiple videos. Use vidoes field instead."
  )
  public static func video<T>(selection: Selection<T, Objects.Video?>) -> Selection<T, Objects.Post>
  {
    Selection<T, Objects.Post> {
      try $0.video(selection: selection)
    }
  }

  public static func videos<T>(selection: Selection<T, [Objects.Video]>) -> Selection<
    T, Objects.Post
  > {
    Selection<T, Objects.Post> {
      try $0.videos(selection: selection)
    }
  }
}
extension Objects.PostConnection {

  public static func edges<T>(selection: Selection<T, [Objects.PostEdge]>) -> Selection<
    T, Objects.PostConnection
  > {
    Selection<T, Objects.PostConnection> {
      try $0.edges(selection: selection)
    }
  }

  public static func pageInfo<T>(selection: Selection<T, Objects.PageInfo>) -> Selection<
    T, Objects.PostConnection
  > {
    Selection<T, Objects.PostConnection> {
      try $0.pageInfo(selection: selection)
    }
  }

  public static func totalCount() -> Selection<Int, Objects.PostConnection> {
    Selection<Int, Objects.PostConnection> {
      try $0.totalCount()
    }
  }
}
extension Objects.PostEdge {

  public static func cursor() -> Selection<String, Objects.PostEdge> {
    Selection<String, Objects.PostEdge> {
      try $0.cursor()
    }
  }

  public static func node<T>(selection: Selection<T, Objects.Post>) -> Selection<
    T, Objects.PostEdge
  > {
    Selection<T, Objects.PostEdge> {
      try $0.node(selection: selection)
    }
  }
}
extension Objects.Product {

  public static func createdAt() -> Selection<Date, Objects.Product> {
    Selection<Date, Objects.Product> {
      try $0.createdAt()
    }
  }

  public static func defaultPrice() -> Selection<Decimal, Objects.Product> {
    Selection<Decimal, Objects.Product> {
      try $0.defaultPrice()
    }
  }

  public static func defaultPriceId() -> Selection<String, Objects.Product> {
    Selection<String, Objects.Product> {
      try $0.defaultPriceId()
    }
  }

  public static func entitlementId() -> Selection<String, Objects.Product> {
    Selection<String, Objects.Product> {
      try $0.entitlementId()
    }
  }

  public static func entitlementLookupKey() -> Selection<String, Objects.Product> {
    Selection<String, Objects.Product> {
      try $0.entitlementLookupKey()
    }
  }

  public static func featureId() -> Selection<String, Objects.Product> {
    Selection<String, Objects.Product> {
      try $0.featureId()
    }
  }

  public static func id() -> Selection<String, Objects.Product> {
    Selection<String, Objects.Product> {
      try $0.id()
    }
  }

  public static func marketingFeatures() -> Selection<[String?], Objects.Product> {
    Selection<[String?], Objects.Product> {
      try $0.marketingFeatures()
    }
  }

  public static func name() -> Selection<String, Objects.Product> {
    Selection<String, Objects.Product> {
      try $0.name()
    }
  }

  public static func recurringInterval() -> Selection<Enums.RecurringInterval?, Objects.Product> {
    Selection<Enums.RecurringInterval?, Objects.Product> {
      try $0.recurringInterval()
    }
  }

  public static func updatedAt() -> Selection<Date, Objects.Product> {
    Selection<Date, Objects.Product> {
      try $0.updatedAt()
    }
  }
}
extension Objects.ProjectFeedEvent {

  public static func artist<T>(selection: Selection<T, Objects.Artist>) -> Selection<
    T, Objects.ProjectFeedEvent
  > {
    Selection<T, Objects.ProjectFeedEvent> {
      try $0.artist(selection: selection)
    }
  }

  public static func eventType() -> Selection<Enums.ProjectFeedEventType, Objects.ProjectFeedEvent>
  {
    Selection<Enums.ProjectFeedEventType, Objects.ProjectFeedEvent> {
      try $0.eventType()
    }
  }

  public static func id() -> Selection<UUID, Objects.ProjectFeedEvent> {
    Selection<UUID, Objects.ProjectFeedEvent> {
      try $0.id()
    }
  }

  public static func post<T>(selection: Selection<T, Objects.Post?>) -> Selection<
    T, Objects.ProjectFeedEvent
  > {
    Selection<T, Objects.ProjectFeedEvent> {
      try $0.post(selection: selection)
    }
  }

  public static func song<T>(selection: Selection<T, Objects.Song>) -> Selection<
    T, Objects.ProjectFeedEvent
  > {
    Selection<T, Objects.ProjectFeedEvent> {
      try $0.song(selection: selection)
    }
  }

  public static func track<T>(selection: Selection<T, Objects.Track?>) -> Selection<
    T, Objects.ProjectFeedEvent
  > {
    Selection<T, Objects.ProjectFeedEvent> {
      try $0.track(selection: selection)
    }
  }

  public static func updatedAt() -> Selection<Date, Objects.ProjectFeedEvent> {
    Selection<Date, Objects.ProjectFeedEvent> {
      try $0.updatedAt()
    }
  }
}
extension Objects.ProjectFeedEventConnection {

  public static func edges<T>(selection: Selection<T, [Objects.ProjectFeedEventEdge]>) -> Selection<
    T, Objects.ProjectFeedEventConnection
  > {
    Selection<T, Objects.ProjectFeedEventConnection> {
      try $0.edges(selection: selection)
    }
  }

  public static func pageInfo<T>(selection: Selection<T, Objects.PageInfo>) -> Selection<
    T, Objects.ProjectFeedEventConnection
  > {
    Selection<T, Objects.ProjectFeedEventConnection> {
      try $0.pageInfo(selection: selection)
    }
  }

  public static func totalCount() -> Selection<Int, Objects.ProjectFeedEventConnection> {
    Selection<Int, Objects.ProjectFeedEventConnection> {
      try $0.totalCount()
    }
  }
}
extension Objects.ProjectFeedEventEdge {

  public static func cursor() -> Selection<String, Objects.ProjectFeedEventEdge> {
    Selection<String, Objects.ProjectFeedEventEdge> {
      try $0.cursor()
    }
  }

  public static func node<T>(selection: Selection<T, Objects.ProjectFeedEvent>) -> Selection<
    T, Objects.ProjectFeedEventEdge
  > {
    Selection<T, Objects.ProjectFeedEventEdge> {
      try $0.node(selection: selection)
    }
  }
}
extension Objects.Query {

  public static func adminGetArtist<T>(
    id: OptionalArgument<UUID> = .init(), slug: OptionalArgument<String> = .init(),
    selection: Selection<T, Objects.AdminGetArtist>
  ) -> Selection<T, Objects.Query> {
    Selection<T, Objects.Query> {
      try $0.adminGetArtist(id: id, slug: slug, selection: selection)
    }
  }

  public static func adminGetArtists<T>(selection: Selection<T, [Objects.Artist]>) -> Selection<
    T, Objects.Query
  > {
    Selection<T, Objects.Query> {
      try $0.adminGetArtists(selection: selection)
    }
  }

  public static func adminGetSong<T>(
    id: OptionalArgument<UUID> = .init(), slug: OptionalArgument<String> = .init(),
    selection: Selection<T, Objects.Song>
  ) -> Selection<T, Objects.Query> {
    Selection<T, Objects.Query> {
      try $0.adminGetSong(id: id, slug: slug, selection: selection)
    }
  }

  public static func adminGetSongs<T>(selection: Selection<T, [Objects.Song]>) -> Selection<
    T, Objects.Query
  > {
    Selection<T, Objects.Query> {
      try $0.adminGetSongs(selection: selection)
    }
  }

  public static func adminGetTransactions<T>(selection: Selection<T, [Objects.Transaction]>)
    -> Selection<T, Objects.Query>
  {
    Selection<T, Objects.Query> {
      try $0.adminGetTransactions(selection: selection)
    }
  }

  public static func adminGetUser<T>(id: UUID, selection: Selection<T, Objects.User>) -> Selection<
    T, Objects.Query
  > {
    Selection<T, Objects.Query> {
      try $0.adminGetUser(id: id, selection: selection)
    }
  }

  public static func adminGetUsers<T>(selection: Selection<T, [Objects.User]>) -> Selection<
    T, Objects.Query
  > {
    Selection<T, Objects.Query> {
      try $0.adminGetUsers(selection: selection)
    }
  }

  public static func artist<T>(
    id: OptionalArgument<UUID> = .init(), slug: OptionalArgument<String> = .init(),
    selection: Selection<T, Objects.Artist?>
  ) -> Selection<T, Objects.Query> {
    Selection<T, Objects.Query> {
      try $0.artist(id: id, slug: slug, selection: selection)
    }
  }

  public static func artists<T>(
    after: OptionalArgument<String> = .init(), first: OptionalArgument<Int> = .init(),
    limit: OptionalArgument<Int> = .init(), selection: Selection<T, [Objects.Artist]>
  ) -> Selection<T, Objects.Query> {
    Selection<T, Objects.Query> {
      try $0.artists(after: after, first: first, limit: limit, selection: selection)
    }
  }

  public static func artistsV2<T>(
    after: OptionalArgument<String> = .init(), first: OptionalArgument<Int> = .init(),
    selection: Selection<T, Objects.ArtistConnection>
  ) -> Selection<T, Objects.Query> {
    Selection<T, Objects.Query> {
      try $0.artistsV2(after: after, first: first, selection: selection)
    }
  }

  public static func checkoutSession<T>(
    id: String, selection: Selection<T, Objects.CheckoutSession>
  ) -> Selection<T, Objects.Query> {
    Selection<T, Objects.Query> {
      try $0.checkoutSession(id: id, selection: selection)
    }
  }

  public static func clientVersionPolicy<T>(
    platform: String, version: String, selection: Selection<T, Objects.ClientVersionPolicyResult>
  ) -> Selection<T, Objects.Query> {
    Selection<T, Objects.Query> {
      try $0.clientVersionPolicy(platform: platform, version: version, selection: selection)
    }
  }

  public static func discoverPosts<T>(
    after: OptionalArgument<String> = .init(), first: OptionalArgument<Int> = .init(), seed: Double,
    selection: Selection<T, Objects.PostConnection>
  ) -> Selection<T, Objects.Query> {
    Selection<T, Objects.Query> {
      try $0.discoverPosts(after: after, first: first, seed: seed, selection: selection)
    }
  }

  public static func entitlement<T>(id: UUID, selection: Selection<T, Objects.Entitlement?>)
    -> Selection<T, Objects.Query>
  {
    Selection<T, Objects.Query> {
      try $0.entitlement(id: id, selection: selection)
    }
  }

  public static func entitlements<T>(
    songId: OptionalArgument<UUID> = .init(), userId: OptionalArgument<UUID> = .init(),
    selection: Selection<T, [Objects.Entitlement]>
  ) -> Selection<T, Objects.Query> {
    Selection<T, Objects.Query> {
      try $0.entitlements(songId: songId, userId: userId, selection: selection)
    }
  }

  public static func fanProfile<T>(userId: String, selection: Selection<T, Objects.FanProfile?>)
    -> Selection<T, Objects.Query>
  {
    Selection<T, Objects.Query> {
      try $0.fanProfile(userId: userId, selection: selection)
    }
  }

  public static func me<T>(selection: Selection<T, Objects.User>) -> Selection<T, Objects.Query> {
    Selection<T, Objects.Query> {
      try $0.me(selection: selection)
    }
  }

  public static func product<T>(id: String, selection: Selection<T, Objects.Product?>) -> Selection<
    T, Objects.Query
  > {
    Selection<T, Objects.Query> {
      try $0.product(id: id, selection: selection)
    }
  }

  public static func products<T>(selection: Selection<T, [Objects.Product]>) -> Selection<
    T, Objects.Query
  > {
    Selection<T, Objects.Query> {
      try $0.products(selection: selection)
    }
  }
  /// Fetches the Redwood root schema.

  public static func redwood<T>(selection: Selection<T, Objects.Redwood?>) -> Selection<
    T, Objects.Query
  > {
    Selection<T, Objects.Query> {
      try $0.redwood(selection: selection)
    }
  }

  public static func revenueReport<T>(
    artistId: OptionalArgument<UUID> = .init(), selection: Selection<T, Objects.RevenueReport>
  ) -> Selection<T, Objects.Query> {
    Selection<T, Objects.Query> {
      try $0.revenueReport(artistId: artistId, selection: selection)
    }
  }

  public static func search<T>(
    n: OptionalArgument<Int> = .init(), query: String,
    selection: Selection<T, [Objects.SearchResult]>
  ) -> Selection<T, Objects.Query> {
    Selection<T, Objects.Query> {
      try $0.search(n: n, query: query, selection: selection)
    }
  }

  public static func sellingTerms<T>(selection: Selection<T, Objects.SellingTerms>) -> Selection<
    T, Objects.Query
  > {
    Selection<T, Objects.Query> {
      try $0.sellingTerms(selection: selection)
    }
  }

  public static func song<T>(
    artistSlug: OptionalArgument<String> = .init(), id: OptionalArgument<UUID> = .init(),
    songSlug: OptionalArgument<String> = .init(), selection: Selection<T, Objects.Song?>
  ) -> Selection<T, Objects.Query> {
    Selection<T, Objects.Query> {
      try $0.song(artistSlug: artistSlug, id: id, songSlug: songSlug, selection: selection)
    }
  }

  public static func songs<T>(
    artistSlug: OptionalArgument<String> = .init(), id: OptionalArgument<UUID> = .init(),
    limit: OptionalArgument<Int> = .init(), songSlug: OptionalArgument<String> = .init(),
    selection: Selection<T, [Objects.Song?]?>
  ) -> Selection<T, Objects.Query> {
    Selection<T, Objects.Query> {
      try $0.songs(
        artistSlug: artistSlug, id: id, limit: limit, songSlug: songSlug, selection: selection)
    }
  }

  public static func supportedClients<T>(
    endpoint: OptionalArgument<String> = .init(), selection: Selection<T, [Objects.SupportedClient]>
  ) -> Selection<T, Objects.Query> {
    Selection<T, Objects.Query> {
      try $0.supportedClients(endpoint: endpoint, selection: selection)
    }
  }

  public static func transaction<T>(id: UUID, selection: Selection<T, Objects.Transaction?>)
    -> Selection<T, Objects.Query>
  {
    Selection<T, Objects.Query> {
      try $0.transaction(id: id, selection: selection)
    }
  }
}
extension Objects.Redwood {
  /// The current user.

  public static func currentUser() -> Selection<String?, Objects.Redwood> {
    Selection<String?, Objects.Redwood> {
      try $0.currentUser()
    }
  }
  /// The version of Prisma.

  public static func prismaVersion() -> Selection<String?, Objects.Redwood> {
    Selection<String?, Objects.Redwood> {
      try $0.prismaVersion()
    }
  }
  /// The version of Redwood.

  public static func version() -> Selection<String?, Objects.Redwood> {
    Selection<String?, Objects.Redwood> {
      try $0.version()
    }
  }
}
extension Objects.RevenueReport {

  public static func artist<T>(selection: Selection<T, Objects.Artist>) -> Selection<
    T, Objects.RevenueReport
  > {
    Selection<T, Objects.RevenueReport> {
      try $0.artist(selection: selection)
    }
  }

  public static func createdAt() -> Selection<Date, Objects.RevenueReport> {
    Selection<Date, Objects.RevenueReport> {
      try $0.createdAt()
    }
  }

  public static func grossRevenue() -> Selection<Decimal?, Objects.RevenueReport> {
    Selection<Decimal?, Objects.RevenueReport> {
      try $0.grossRevenue()
    }
  }

  public static func lifetimeEarnings() -> Selection<Decimal?, Objects.RevenueReport> {
    Selection<Decimal?, Objects.RevenueReport> {
      try $0.lifetimeEarnings()
    }
  }

  public static func lifetimeUnitSales() -> Selection<Int, Objects.RevenueReport> {
    Selection<Int, Objects.RevenueReport> {
      try $0.lifetimeUnitSales()
    }
  }

  public static func premiumPurchases() -> Selection<Int, Objects.RevenueReport> {
    Selection<Int, Objects.RevenueReport> {
      try $0.premiumPurchases()
    }
  }

  public static func releases() -> Selection<[Date], Objects.RevenueReport> {
    Selection<[Date], Objects.RevenueReport> {
      try $0.releases()
    }
  }

  public static func transactions<T>(selection: Selection<T, [Objects.Transaction]>) -> Selection<
    T, Objects.RevenueReport
  > {
    Selection<T, Objects.RevenueReport> {
      try $0.transactions(selection: selection)
    }
  }
}
extension Objects.SearchResult {

  public static func artistId() -> Selection<UUID, Objects.SearchResult> {
    Selection<UUID, Objects.SearchResult> {
      try $0.artistId()
    }
  }

  public static func artistName() -> Selection<String, Objects.SearchResult> {
    Selection<String, Objects.SearchResult> {
      try $0.artistName()
    }
  }

  public static func label() -> Selection<String, Objects.SearchResult> {
    Selection<String, Objects.SearchResult> {
      try $0.label()
    }
  }

  public static func rank() -> Selection<Int, Objects.SearchResult> {
    Selection<Int, Objects.SearchResult> {
      try $0.rank()
    }
  }

  public static func songId() -> Selection<UUID, Objects.SearchResult> {
    Selection<UUID, Objects.SearchResult> {
      try $0.songId()
    }
  }

  public static func songTitle() -> Selection<String, Objects.SearchResult> {
    Selection<String, Objects.SearchResult> {
      try $0.songTitle()
    }
  }
}
extension Objects.SellingTerms {
  /// What the artist keeps from one song sale, after Apple and MAJR's share.

  public static func artistEarningsPerSong() -> Selection<Decimal, Objects.SellingTerms> {
    Selection<Decimal, Objects.SellingTerms> {
      try $0.artistEarningsPerSong()
    }
  }
  /// The artist's share of what is left after the payment fee, e.g. 0.8.

  public static func artistShare() -> Selection<Double, Objects.SellingTerms> {
    Selection<Double, Objects.SellingTerms> {
      try $0.artistShare()
    }
  }
  /// What fans pay for a paid song.

  public static func songPrice() -> Selection<Decimal, Objects.SellingTerms> {
    Selection<Decimal, Objects.SellingTerms> {
      try $0.songPrice()
    }
  }
}
extension Objects.Song {

  public static func adminPosts<T>(selection: Selection<T, [Objects.Post]?>) -> Selection<
    T, Objects.Song
  > {
    Selection<T, Objects.Song> {
      try $0.adminPosts(selection: selection)
    }
  }

  public static func adminTracks<T>(selection: Selection<T, [Objects.Track]>) -> Selection<
    T, Objects.Song
  > {
    Selection<T, Objects.Song> {
      try $0.adminTracks(selection: selection)
    }
  }

  public static func artist<T>(selection: Selection<T, Objects.Artist>) -> Selection<
    T, Objects.Song
  > {
    Selection<T, Objects.Song> {
      try $0.artist(selection: selection)
    }
  }

  public static func artistId() -> Selection<UUID, Objects.Song> {
    Selection<UUID, Objects.Song> {
      try $0.artistId()
    }
  }

  @available(
    *, deprecated,
    message: "This field is no longer supported. Access content fields directly from the Song type."
  )
  public static func content<T>(selection: Selection<T, Objects.SongContent?>) -> Selection<
    T, Objects.Song
  > {
    Selection<T, Objects.Song> {
      try $0.content(selection: selection)
    }
  }

  public static func coverImage<T>(selection: Selection<T, Objects.Image?>) -> Selection<
    T, Objects.Song
  > {
    Selection<T, Objects.Song> {
      try $0.coverImage(selection: selection)
    }
  }

  public static func coverVideo<T>(selection: Selection<T, Objects.Video?>) -> Selection<
    T, Objects.Song
  > {
    Selection<T, Objects.Song> {
      try $0.coverVideo(selection: selection)
    }
  }

  public static func createdAt() -> Selection<Date, Objects.Song> {
    Selection<Date, Objects.Song> {
      try $0.createdAt()
    }
  }

  public static func entitlements<T>(selection: Selection<T, [Objects.Entitlement]>) -> Selection<
    T, Objects.Song
  > {
    Selection<T, Objects.Song> {
      try $0.entitlements(selection: selection)
    }
  }

  public static func id() -> Selection<UUID, Objects.Song> {
    Selection<UUID, Objects.Song> {
      try $0.id()
    }
  }

  public static func isFollowing() -> Selection<Bool, Objects.Song> {
    Selection<Bool, Objects.Song> {
      try $0.isFollowing()
    }
  }

  public static func hasPaidExtras() -> Selection<Bool, Objects.Song> {
    Selection<Bool, Objects.Song> {
      try $0.hasPaidExtras()
    }
  }

  public static func isPromoted() -> Selection<Bool, Objects.Song> {
    Selection<Bool, Objects.Song> {
      try $0.isPromoted()
    }
  }

  public static func lyrics<T>(selection: Selection<T, [Objects.LyricSection]>) -> Selection<
    T, Objects.Song
  > {
    Selection<T, Objects.Song> {
      try $0.lyrics(selection: selection)
    }
  }

  public static func lyricsDocument() -> Selection<String?, Objects.Song> {
    Selection<String?, Objects.Song> {
      try $0.lyricsDocument()
    }
  }

  public static func posts<T>(
    limit: OptionalArgument<Int> = .init(), selection: Selection<T, [Objects.Post]>
  ) -> Selection<T, Objects.Song> {
    Selection<T, Objects.Song> {
      try $0.posts(limit: limit, selection: selection)
    }
  }

  public static func postsV2<T>(
    after: OptionalArgument<String> = .init(), first: OptionalArgument<Int> = .init(),
    selection: Selection<T, Objects.PostConnection>
  ) -> Selection<T, Objects.Song> {
    Selection<T, Objects.Song> {
      try $0.postsV2(after: after, first: first, selection: selection)
    }
  }

  public static func premiumPosts<T>(
    limit: OptionalArgument<Int> = .init(), selection: Selection<T, [Objects.Post]>
  ) -> Selection<T, Objects.Song> {
    Selection<T, Objects.Song> {
      try $0.premiumPosts(limit: limit, selection: selection)
    }
  }

  public static func premiumTracks<T>(
    limit: OptionalArgument<Int> = .init(), selection: Selection<T, [Objects.Track]>
  ) -> Selection<T, Objects.Song> {
    Selection<T, Objects.Song> {
      try $0.premiumTracks(limit: limit, selection: selection)
    }
  }

  public static func preview<T>(selection: Selection<T, Objects.SongContent?>) -> Selection<
    T, Objects.Song
  > {
    Selection<T, Objects.Song> {
      try $0.preview(selection: selection)
    }
  }

  public static func price() -> Selection<Decimal?, Objects.Song> {
    Selection<Decimal?, Objects.Song> {
      try $0.price()
    }
  }

  public static func releasedAt() -> Selection<Date?, Objects.Song> {
    Selection<Date?, Objects.Song> {
      try $0.releasedAt()
    }
  }

  public static func requiresEntitlement() -> Selection<Bool, Objects.Song> {
    Selection<Bool, Objects.Song> {
      try $0.requiresEntitlement()
    }
  }

  public static func slug() -> Selection<String, Objects.Song> {
    Selection<String, Objects.Song> {
      try $0.slug()
    }
  }

  public static func status() -> Selection<Enums.SongStatus, Objects.Song> {
    Selection<Enums.SongStatus, Objects.Song> {
      try $0.status()
    }
  }

  public static func tier() -> Selection<Enums.OfferTier, Objects.Song> {
    Selection<Enums.OfferTier, Objects.Song> {
      try $0.tier()
    }
  }

  public static func title() -> Selection<String, Objects.Song> {
    Selection<String, Objects.Song> {
      try $0.title()
    }
  }
  /// limit bounds the list AFTER tier/entitlement filtering (limit: 3 means "3
  /// tracks you can see"), clamped server-side. Omitted = all, as before.

  public static func tracks<T>(
    limit: OptionalArgument<Int> = .init(), selection: Selection<T, [Objects.Track]>
  ) -> Selection<T, Objects.Song> {
    Selection<T, Objects.Song> {
      try $0.tracks(limit: limit, selection: selection)
    }
  }

  public static func updatedAt() -> Selection<Date, Objects.Song> {
    Selection<Date, Objects.Song> {
      try $0.updatedAt()
    }
  }

  public static func uploads<T>(selection: Selection<T, [Objects.Upload]>) -> Selection<
    T, Objects.Song
  > {
    Selection<T, Objects.Song> {
      try $0.uploads(selection: selection)
    }
  }

  public static func userHasEntitlement() -> Selection<Bool?, Objects.Song> {
    Selection<Bool?, Objects.Song> {
      try $0.userHasEntitlement()
    }
  }
}
extension Objects.SongConnection {

  public static func edges<T>(selection: Selection<T, [Objects.SongEdge]>) -> Selection<
    T, Objects.SongConnection
  > {
    Selection<T, Objects.SongConnection> {
      try $0.edges(selection: selection)
    }
  }

  public static func pageInfo<T>(selection: Selection<T, Objects.PageInfo>) -> Selection<
    T, Objects.SongConnection
  > {
    Selection<T, Objects.SongConnection> {
      try $0.pageInfo(selection: selection)
    }
  }

  public static func totalCount() -> Selection<Int, Objects.SongConnection> {
    Selection<Int, Objects.SongConnection> {
      try $0.totalCount()
    }
  }
}
extension Objects.SongContent {

  public static func lyrics<T>(selection: Selection<T, [Objects.LyricSection]>) -> Selection<
    T, Objects.SongContent
  > {
    Selection<T, Objects.SongContent> {
      try $0.lyrics(selection: selection)
    }
  }

  public static func posts<T>(selection: Selection<T, [Objects.Post]>) -> Selection<
    T, Objects.SongContent
  > {
    Selection<T, Objects.SongContent> {
      try $0.posts(selection: selection)
    }
  }

  public static func premiumPosts<T>(selection: Selection<T, [Objects.Post]>) -> Selection<
    T, Objects.SongContent
  > {
    Selection<T, Objects.SongContent> {
      try $0.premiumPosts(selection: selection)
    }
  }

  public static func premiumTracks<T>(selection: Selection<T, [Objects.Track]>) -> Selection<
    T, Objects.SongContent
  > {
    Selection<T, Objects.SongContent> {
      try $0.premiumTracks(selection: selection)
    }
  }

  public static func publishedAt() -> Selection<Date, Objects.SongContent> {
    Selection<Date, Objects.SongContent> {
      try $0.publishedAt()
    }
  }

  public static func tracks<T>(selection: Selection<T, [Objects.Track]>) -> Selection<
    T, Objects.SongContent
  > {
    Selection<T, Objects.SongContent> {
      try $0.tracks(selection: selection)
    }
  }
}
extension Objects.SongEdge {

  public static func cursor() -> Selection<String, Objects.SongEdge> {
    Selection<String, Objects.SongEdge> {
      try $0.cursor()
    }
  }

  public static func node<T>(selection: Selection<T, Objects.Song>) -> Selection<
    T, Objects.SongEdge
  > {
    Selection<T, Objects.SongEdge> {
      try $0.node(selection: selection)
    }
  }
}
extension Objects.StripePaymentIntent {

  public static func clientSecret() -> Selection<String, Objects.StripePaymentIntent> {
    Selection<String, Objects.StripePaymentIntent> {
      try $0.clientSecret()
    }
  }

  public static func id() -> Selection<String, Objects.StripePaymentIntent> {
    Selection<String, Objects.StripePaymentIntent> {
      try $0.id()
    }
  }
}
extension Objects.SupportedClient {

  public static func createdAt() -> Selection<Date, Objects.SupportedClient> {
    Selection<Date, Objects.SupportedClient> {
      try $0.createdAt()
    }
  }

  public static func endpoint() -> Selection<String, Objects.SupportedClient> {
    Selection<String, Objects.SupportedClient> {
      try $0.endpoint()
    }
  }

  public static func id() -> Selection<UUID, Objects.SupportedClient> {
    Selection<UUID, Objects.SupportedClient> {
      try $0.id()
    }
  }

  public static func updatedAt() -> Selection<Date?, Objects.SupportedClient> {
    Selection<Date?, Objects.SupportedClient> {
      try $0.updatedAt()
    }
  }

  public static func version() -> Selection<String, Objects.SupportedClient> {
    Selection<String, Objects.SupportedClient> {
      try $0.version()
    }
  }
}
extension Objects.Track {

  public static func audio<T>(selection: Selection<T, Objects.Audio?>) -> Selection<
    T, Objects.Track
  > {
    Selection<T, Objects.Track> {
      try $0.audio(selection: selection)
    }
  }

  public static func caption() -> Selection<String, Objects.Track> {
    Selection<String, Objects.Track> {
      try $0.caption()
    }
  }

  public static func coverImage<T>(selection: Selection<T, Objects.Image?>) -> Selection<
    T, Objects.Track
  > {
    Selection<T, Objects.Track> {
      try $0.coverImage(selection: selection)
    }
  }

  public static func createdAt() -> Selection<Date, Objects.Track> {
    Selection<Date, Objects.Track> {
      try $0.createdAt()
    }
  }

  public static func filename() -> Selection<String?, Objects.Track> {
    Selection<String?, Objects.Track> {
      try $0.filename()
    }
  }

  public static func id() -> Selection<UUID, Objects.Track> {
    Selection<UUID, Objects.Track> {
      try $0.id()
    }
  }

  public static func price() -> Selection<Decimal?, Objects.Track> {
    Selection<Decimal?, Objects.Track> {
      try $0.price()
    }
  }

  public static func requiresEntitlement() -> Selection<Bool, Objects.Track> {
    Selection<Bool, Objects.Track> {
      try $0.requiresEntitlement()
    }
  }

  public static func song<T>(selection: Selection<T, Objects.Song?>) -> Selection<T, Objects.Track>
  {
    Selection<T, Objects.Track> {
      try $0.song(selection: selection)
    }
  }

  public static func sortOrder() -> Selection<Int?, Objects.Track> {
    Selection<Int?, Objects.Track> {
      try $0.sortOrder()
    }
  }

  public static func tier() -> Selection<Enums.OfferTier, Objects.Track> {
    Selection<Enums.OfferTier, Objects.Track> {
      try $0.tier()
    }
  }

  public static func title() -> Selection<String, Objects.Track> {
    Selection<String, Objects.Track> {
      try $0.title()
    }
  }

  public static func type() -> Selection<Enums.TrackType, Objects.Track> {
    Selection<Enums.TrackType, Objects.Track> {
      try $0.type()
    }
  }

  public static func updatedAt() -> Selection<Date, Objects.Track> {
    Selection<Date, Objects.Track> {
      try $0.updatedAt()
    }
  }

  public static func userHasEntitlement() -> Selection<Bool?, Objects.Track> {
    Selection<Bool?, Objects.Track> {
      try $0.userHasEntitlement()
    }
  }
}
extension Objects.Transaction {

  public static func amount() -> Selection<Decimal, Objects.Transaction> {
    Selection<Decimal, Objects.Transaction> {
      try $0.amount()
    }
  }

  public static func appStoreTransaction() -> Selection<String?, Objects.Transaction> {
    Selection<String?, Objects.Transaction> {
      try $0.appStoreTransaction()
    }
  }

  public static func createdAt() -> Selection<Date, Objects.Transaction> {
    Selection<Date, Objects.Transaction> {
      try $0.createdAt()
    }
  }

  public static func id() -> Selection<UUID, Objects.Transaction> {
    Selection<UUID, Objects.Transaction> {
      try $0.id()
    }
  }

  public static func post<T>(selection: Selection<T, Objects.Post?>) -> Selection<
    T, Objects.Transaction
  > {
    Selection<T, Objects.Transaction> {
      try $0.post(selection: selection)
    }
  }

  public static func postId() -> Selection<UUID?, Objects.Transaction> {
    Selection<UUID?, Objects.Transaction> {
      try $0.postId()
    }
  }

  public static func song<T>(selection: Selection<T, Objects.Song?>) -> Selection<
    T, Objects.Transaction
  > {
    Selection<T, Objects.Transaction> {
      try $0.song(selection: selection)
    }
  }

  public static func songId() -> Selection<UUID?, Objects.Transaction> {
    Selection<UUID?, Objects.Transaction> {
      try $0.songId()
    }
  }

  public static func status() -> Selection<Enums.TransactionStatus, Objects.Transaction> {
    Selection<Enums.TransactionStatus, Objects.Transaction> {
      try $0.status()
    }
  }

  public static func track<T>(selection: Selection<T, Objects.Track?>) -> Selection<
    T, Objects.Transaction
  > {
    Selection<T, Objects.Transaction> {
      try $0.track(selection: selection)
    }
  }

  public static func trackId() -> Selection<UUID?, Objects.Transaction> {
    Selection<UUID?, Objects.Transaction> {
      try $0.trackId()
    }
  }

  public static func updatedAt() -> Selection<Date?, Objects.Transaction> {
    Selection<Date?, Objects.Transaction> {
      try $0.updatedAt()
    }
  }

  public static func user<T>(selection: Selection<T, Objects.User>) -> Selection<
    T, Objects.Transaction
  > {
    Selection<T, Objects.Transaction> {
      try $0.user(selection: selection)
    }
  }

  public static func userId() -> Selection<UUID, Objects.Transaction> {
    Selection<UUID, Objects.Transaction> {
      try $0.userId()
    }
  }
}
extension Objects.Upload {

  public static func contentType() -> Selection<String, Objects.Upload> {
    Selection<String, Objects.Upload> {
      try $0.contentType()
    }
  }

  public static func createdAt() -> Selection<Date, Objects.Upload> {
    Selection<Date, Objects.Upload> {
      try $0.createdAt()
    }
  }

  public static func error() -> Selection<String?, Objects.Upload> {
    Selection<String?, Objects.Upload> {
      try $0.error()
    }
  }

  public static func fileExtension() -> Selection<String, Objects.Upload> {
    Selection<String, Objects.Upload> {
      try $0.fileExtension()
    }
  }

  public static func filename() -> Selection<String, Objects.Upload> {
    Selection<String, Objects.Upload> {
      try $0.filename()
    }
  }

  public static func id() -> Selection<UUID, Objects.Upload> {
    Selection<UUID, Objects.Upload> {
      try $0.id()
    }
  }

  public static func sourcePath() -> Selection<String, Objects.Upload> {
    Selection<String, Objects.Upload> {
      try $0.sourcePath()
    }
  }

  public static func status() -> Selection<Enums.UploadStatus, Objects.Upload> {
    Selection<Enums.UploadStatus, Objects.Upload> {
      try $0.status()
    }
  }

  public static func updatedAt() -> Selection<Date, Objects.Upload> {
    Selection<Date, Objects.Upload> {
      try $0.updatedAt()
    }
  }

  public static func uploadUrl() -> Selection<String, Objects.Upload> {
    Selection<String, Objects.Upload> {
      try $0.uploadUrl()
    }
  }

  public static func user<T>(selection: Selection<T, Objects.User?>) -> Selection<T, Objects.Upload>
  {
    Selection<T, Objects.Upload> {
      try $0.user(selection: selection)
    }
  }
}
extension Objects.User {

  public static func createdAt() -> Selection<Date, Objects.User> {
    Selection<Date, Objects.User> {
      try $0.createdAt()
    }
  }

  public static func email() -> Selection<String?, Objects.User> {
    Selection<String?, Objects.User> {
      try $0.email()
    }
  }

  public static func entitlements<T>(selection: Selection<T, [Objects.Entitlement]>) -> Selection<
    T, Objects.User
  > {
    Selection<T, Objects.User> {
      try $0.entitlements(selection: selection)
    }
  }

  public static func fanProfile<T>(selection: Selection<T, Objects.FanProfile?>) -> Selection<
    T, Objects.User
  > {
    Selection<T, Objects.User> {
      try $0.fanProfile(selection: selection)
    }
  }

  public static func id() -> Selection<UUID, Objects.User> {
    Selection<UUID, Objects.User> {
      try $0.id()
    }
  }

  public static func lastSeenAt() -> Selection<Date?, Objects.User> {
    Selection<Date?, Objects.User> {
      try $0.lastSeenAt()
    }
  }

  public static func memberOf<T>(selection: Selection<T, [Objects.Artist]>) -> Selection<
    T, Objects.User
  > {
    Selection<T, Objects.User> {
      try $0.memberOf(selection: selection)
    }
  }

  public static func phone() -> Selection<String?, Objects.User> {
    Selection<String?, Objects.User> {
      try $0.phone()
    }
  }

  public static func roles() -> Selection<Enums.UserRole?, Objects.User> {
    Selection<Enums.UserRole?, Objects.User> {
      try $0.roles()
    }
  }

  public static func updatedAt() -> Selection<Date, Objects.User> {
    Selection<Date, Objects.User> {
      try $0.updatedAt()
    }
  }
}
extension Objects.Video {

  public static func aspectRatio() -> Selection<Double, Objects.Video> {
    Selection<Double, Objects.Video> {
      try $0.aspectRatio()
    }
  }

  public static func createdAt() -> Selection<Date, Objects.Video> {
    Selection<Date, Objects.Video> {
      try $0.createdAt()
    }
  }

  public static func duration() -> Selection<Int, Objects.Video> {
    Selection<Int, Objects.Video> {
      try $0.duration()
    }
  }

  public static func id() -> Selection<UUID, Objects.Video> {
    Selection<UUID, Objects.Video> {
      try $0.id()
    }
  }

  public static func path() -> Selection<String, Objects.Video> {
    Selection<String, Objects.Video> {
      try $0.path()
    }
  }

  public static func poster<T>(selection: Selection<T, Objects.Image>) -> Selection<
    T, Objects.Video
  > {
    Selection<T, Objects.Video> {
      try $0.poster(selection: selection)
    }
  }

  public static func updatedAt() -> Selection<Date, Objects.Video> {
    Selection<Date, Objects.Video> {
      try $0.updatedAt()
    }
  }
}

// MARK: - Interfaces
public enum Interfaces {}

// MARK: - Unions
public enum Unions {}

// MARK: - Enums
public enum Enums {}
extension Enums {
  /// ClientVersionStatus
  public enum ClientVersionStatus: String, CaseIterable, Codable {

    case allowed = "ALLOWED"

    case malformed = "MALFORMED"

    case upgradeRequired = "UPGRADE_REQUIRED"
  }
}

extension Enums.ClientVersionStatus: GraphQLScalar {
  public init(from data: AnyCodable) throws {
    switch data.value {
    case let string as String:
      if let value = Enums.ClientVersionStatus(rawValue: string) {
        self = value
      } else {
        throw ScalarDecodingError.unknownEnumCase(value: string)
      }
    default:
      throw ScalarDecodingError.unexpectedScalarType(
        expected: "ClientVersionStatus",
        received: data.value
      )
    }
  }

  public static var mockValue = Self.allowed
}
extension Enums {
  /// ClientVersionUpgradeCause
  public enum ClientVersionUpgradeCause: String, CaseIterable, Codable {

    case belowMinimum = "BELOW_MINIMUM"

    case blockedRange = "BLOCKED_RANGE"

    case blockedVersion = "BLOCKED_VERSION"
  }
}

extension Enums.ClientVersionUpgradeCause: GraphQLScalar {
  public init(from data: AnyCodable) throws {
    switch data.value {
    case let string as String:
      if let value = Enums.ClientVersionUpgradeCause(rawValue: string) {
        self = value
      } else {
        throw ScalarDecodingError.unknownEnumCase(value: string)
      }
    default:
      throw ScalarDecodingError.unexpectedScalarType(
        expected: "ClientVersionUpgradeCause",
        received: data.value
      )
    }
  }

  public static var mockValue = Self.belowMinimum
}
extension Enums {
  /// ContactType
  public enum ContactType: String, CaseIterable, Codable {

    case artist = "ARTIST"

    case fan = "FAN"
  }
}

extension Enums.ContactType: GraphQLScalar {
  public init(from data: AnyCodable) throws {
    switch data.value {
    case let string as String:
      if let value = Enums.ContactType(rawValue: string) {
        self = value
      } else {
        throw ScalarDecodingError.unknownEnumCase(value: string)
      }
    default:
      throw ScalarDecodingError.unexpectedScalarType(
        expected: "ContactType",
        received: data.value
      )
    }
  }

  public static var mockValue = Self.artist
}
extension Enums {
  /// LyricSectionType
  public enum LyricSectionType: String, CaseIterable, Codable {

    case chorus = "CHORUS"

    case verse = "VERSE"
  }
}

extension Enums.LyricSectionType: GraphQLScalar {
  public init(from data: AnyCodable) throws {
    switch data.value {
    case let string as String:
      if let value = Enums.LyricSectionType(rawValue: string) {
        self = value
      } else {
        throw ScalarDecodingError.unknownEnumCase(value: string)
      }
    default:
      throw ScalarDecodingError.unexpectedScalarType(
        expected: "LyricSectionType",
        received: data.value
      )
    }
  }

  public static var mockValue = Self.chorus
}
extension Enums {
  /// OfferTier
  public enum OfferTier: String, CaseIterable, Codable {

    case free = "FREE"

    case paid = "PAID"

    case promotional = "PROMOTIONAL"
  }
}

extension Enums.OfferTier: GraphQLScalar {
  public init(from data: AnyCodable) throws {
    switch data.value {
    case let string as String:
      if let value = Enums.OfferTier(rawValue: string) {
        self = value
      } else {
        throw ScalarDecodingError.unknownEnumCase(value: string)
      }
    default:
      throw ScalarDecodingError.unexpectedScalarType(
        expected: "OfferTier",
        received: data.value
      )
    }
  }

  public static var mockValue = Self.free
}
extension Enums {
  /// PaymentStatus
  public enum PaymentStatus: String, CaseIterable, Codable {

    case noPaymentRequired = "NO_PAYMENT_REQUIRED"

    case paid = "PAID"

    case unpaid = "UNPAID"
  }
}

extension Enums.PaymentStatus: GraphQLScalar {
  public init(from data: AnyCodable) throws {
    switch data.value {
    case let string as String:
      if let value = Enums.PaymentStatus(rawValue: string) {
        self = value
      } else {
        throw ScalarDecodingError.unknownEnumCase(value: string)
      }
    default:
      throw ScalarDecodingError.unexpectedScalarType(
        expected: "PaymentStatus",
        received: data.value
      )
    }
  }

  public static var mockValue = Self.noPaymentRequired
}
extension Enums {
  /// ProjectFeedEventType
  public enum ProjectFeedEventType: String, CaseIterable, Codable {

    case create = "CREATE"

    case update = "UPDATE"
  }
}

extension Enums.ProjectFeedEventType: GraphQLScalar {
  public init(from data: AnyCodable) throws {
    switch data.value {
    case let string as String:
      if let value = Enums.ProjectFeedEventType(rawValue: string) {
        self = value
      } else {
        throw ScalarDecodingError.unknownEnumCase(value: string)
      }
    default:
      throw ScalarDecodingError.unexpectedScalarType(
        expected: "ProjectFeedEventType",
        received: data.value
      )
    }
  }

  public static var mockValue = Self.create
}
extension Enums {
  /// RecurringInterval
  public enum RecurringInterval: String, CaseIterable, Codable {

    case day = "DAY"

    case month = "MONTH"

    case week = "WEEK"

    case year = "YEAR"
  }
}

extension Enums.RecurringInterval: GraphQLScalar {
  public init(from data: AnyCodable) throws {
    switch data.value {
    case let string as String:
      if let value = Enums.RecurringInterval(rawValue: string) {
        self = value
      } else {
        throw ScalarDecodingError.unknownEnumCase(value: string)
      }
    default:
      throw ScalarDecodingError.unexpectedScalarType(
        expected: "RecurringInterval",
        received: data.value
      )
    }
  }

  public static var mockValue = Self.day
}
extension Enums {
  /// SessionStatus
  public enum SessionStatus: String, CaseIterable, Codable {

    case complete = "COMPLETE"

    case expired = "EXPIRED"

    case `open` = "OPEN"
  }
}

extension Enums.SessionStatus: GraphQLScalar {
  public init(from data: AnyCodable) throws {
    switch data.value {
    case let string as String:
      if let value = Enums.SessionStatus(rawValue: string) {
        self = value
      } else {
        throw ScalarDecodingError.unknownEnumCase(value: string)
      }
    default:
      throw ScalarDecodingError.unexpectedScalarType(
        expected: "SessionStatus",
        received: data.value
      )
    }
  }

  public static var mockValue = Self.complete
}
extension Enums {
  /// SongStatus
  public enum SongStatus: String, CaseIterable, Codable {

    case draft = "DRAFT"

    case released = "RELEASED"
  }
}

extension Enums.SongStatus: GraphQLScalar {
  public init(from data: AnyCodable) throws {
    switch data.value {
    case let string as String:
      if let value = Enums.SongStatus(rawValue: string) {
        self = value
      } else {
        throw ScalarDecodingError.unknownEnumCase(value: string)
      }
    default:
      throw ScalarDecodingError.unexpectedScalarType(
        expected: "SongStatus",
        received: data.value
      )
    }
  }

  public static var mockValue = Self.draft
}
extension Enums {
  /// TrackType
  public enum TrackType: String, CaseIterable, Codable {

    case commentary = "COMMENTARY"

    case demo = "DEMO"

    case master = "MASTER"

    case voiceMemo = "VOICE_MEMO"
  }
}

extension Enums.TrackType: GraphQLScalar {
  public init(from data: AnyCodable) throws {
    switch data.value {
    case let string as String:
      if let value = Enums.TrackType(rawValue: string) {
        self = value
      } else {
        throw ScalarDecodingError.unknownEnumCase(value: string)
      }
    default:
      throw ScalarDecodingError.unexpectedScalarType(
        expected: "TrackType",
        received: data.value
      )
    }
  }

  public static var mockValue = Self.commentary
}
extension Enums {
  /// TransactionStatus
  public enum TransactionStatus: String, CaseIterable, Codable {

    case canceled = "CANCELED"

    case failed = "FAILED"

    case pending = "PENDING"

    case refunded = "REFUNDED"

    case success = "SUCCESS"
  }
}

extension Enums.TransactionStatus: GraphQLScalar {
  public init(from data: AnyCodable) throws {
    switch data.value {
    case let string as String:
      if let value = Enums.TransactionStatus(rawValue: string) {
        self = value
      } else {
        throw ScalarDecodingError.unknownEnumCase(value: string)
      }
    default:
      throw ScalarDecodingError.unexpectedScalarType(
        expected: "TransactionStatus",
        received: data.value
      )
    }
  }

  public static var mockValue = Self.canceled
}
extension Enums {
  /// UploadStatus
  public enum UploadStatus: String, CaseIterable, Codable {

    case failed = "FAILED"

    case pending = "PENDING"

    case processed = "PROCESSED"

    case processing = "PROCESSING"

    case uploaded = "UPLOADED"
  }
}

extension Enums.UploadStatus: GraphQLScalar {
  public init(from data: AnyCodable) throws {
    switch data.value {
    case let string as String:
      if let value = Enums.UploadStatus(rawValue: string) {
        self = value
      } else {
        throw ScalarDecodingError.unknownEnumCase(value: string)
      }
    default:
      throw ScalarDecodingError.unexpectedScalarType(
        expected: "UploadStatus",
        received: data.value
      )
    }
  }

  public static var mockValue = Self.failed
}
extension Enums {
  /// UserRole
  public enum UserRole: String, CaseIterable, Codable {

    case admin = "ADMIN"

    case artist = "ARTIST"

    case fan = "FAN"
  }
}

extension Enums.UserRole: GraphQLScalar {
  public init(from data: AnyCodable) throws {
    switch data.value {
    case let string as String:
      if let value = Enums.UserRole(rawValue: string) {
        self = value
      } else {
        throw ScalarDecodingError.unknownEnumCase(value: string)
      }
    default:
      throw ScalarDecodingError.unexpectedScalarType(
        expected: "UserRole",
        received: data.value
      )
    }
  }

  public static var mockValue = Self.admin
}

// MARK: - Input Objects

/// Utility pointer to InputObjects.
public typealias Inputs = InputObjects

public enum InputObjects {}
extension InputObjects {
  public struct CompleteArtistSignupInput: Encodable, Hashable {

    public var artist: String

    public var email: OptionalArgument<String>

    public init(
      artist: String,
      email: OptionalArgument<String> = .init()
    ) {
      self.artist = artist
      self.email = email
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      try container.encode(artist, forKey: .artist)
      if email.hasValue { try container.encode(email, forKey: .email) }
    }

    public enum CodingKeys: String, CodingKey {
      case artist = "artist"
      case email = "email"
    }
  }
}
extension InputObjects {
  public struct CompleteTransactionInput: Encodable, Hashable {

    public var appStoreTransaction: OptionalArgument<String>

    public var jws: OptionalArgument<String>

    public var stripePaymentIntentId: OptionalArgument<String>

    public init(
      appStoreTransaction: OptionalArgument<String> = .init(),
      jws: OptionalArgument<String> = .init(),
      stripePaymentIntentId: OptionalArgument<String> = .init()
    ) {
      self.appStoreTransaction = appStoreTransaction
      self.jws = jws
      self.stripePaymentIntentId = stripePaymentIntentId
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if appStoreTransaction.hasValue {
        try container.encode(appStoreTransaction, forKey: .appStoreTransaction)
      }
      if jws.hasValue { try container.encode(jws, forKey: .jws) }
      if stripePaymentIntentId.hasValue {
        try container.encode(stripePaymentIntentId, forKey: .stripePaymentIntentId)
      }
    }

    public enum CodingKeys: String, CodingKey {
      case appStoreTransaction = "appStoreTransaction"
      case jws = "jws"
      case stripePaymentIntentId = "stripePaymentIntentId"
    }
  }
}
extension InputObjects {
  public struct ContactInput: Encodable, Hashable {

    public var birthday: OptionalArgument<AnyCodable>

    public var city: OptionalArgument<String>

    public var company: OptionalArgument<String>

    public var country: OptionalArgument<String>

    public var email: OptionalArgument<String>

    public var firstName: OptionalArgument<String>

    public var lastName: OptionalArgument<String>

    public var phone: OptionalArgument<String>

    public var state: OptionalArgument<String>

    public var street: OptionalArgument<String>

    public var street2: OptionalArgument<String>

    public var title: OptionalArgument<String>

    public var zip: OptionalArgument<String>

    public init(
      birthday: OptionalArgument<AnyCodable> = .init(),
      city: OptionalArgument<String> = .init(),
      company: OptionalArgument<String> = .init(),
      country: OptionalArgument<String> = .init(),
      email: OptionalArgument<String> = .init(),
      firstName: OptionalArgument<String> = .init(),
      lastName: OptionalArgument<String> = .init(),
      phone: OptionalArgument<String> = .init(),
      state: OptionalArgument<String> = .init(),
      street: OptionalArgument<String> = .init(),
      street2: OptionalArgument<String> = .init(),
      title: OptionalArgument<String> = .init(),
      zip: OptionalArgument<String> = .init()
    ) {
      self.birthday = birthday
      self.city = city
      self.company = company
      self.country = country
      self.email = email
      self.firstName = firstName
      self.lastName = lastName
      self.phone = phone
      self.state = state
      self.street = street
      self.street2 = street2
      self.title = title
      self.zip = zip
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if birthday.hasValue { try container.encode(birthday, forKey: .birthday) }
      if city.hasValue { try container.encode(city, forKey: .city) }
      if company.hasValue { try container.encode(company, forKey: .company) }
      if country.hasValue { try container.encode(country, forKey: .country) }
      if email.hasValue { try container.encode(email, forKey: .email) }
      if firstName.hasValue { try container.encode(firstName, forKey: .firstName) }
      if lastName.hasValue { try container.encode(lastName, forKey: .lastName) }
      if phone.hasValue { try container.encode(phone, forKey: .phone) }
      if state.hasValue { try container.encode(state, forKey: .state) }
      if street.hasValue { try container.encode(street, forKey: .street) }
      if street2.hasValue { try container.encode(street2, forKey: .street2) }
      if title.hasValue { try container.encode(title, forKey: .title) }
      if zip.hasValue { try container.encode(zip, forKey: .zip) }
    }

    public enum CodingKeys: String, CodingKey {
      case birthday = "birthday"
      case city = "city"
      case company = "company"
      case country = "country"
      case email = "email"
      case firstName = "firstName"
      case lastName = "lastName"
      case phone = "phone"
      case state = "state"
      case street = "street"
      case street2 = "street2"
      case title = "title"
      case zip = "zip"
    }
  }
}
extension InputObjects {
  public struct CreateArtistInput: Encodable, Hashable {

    public var coverImage: OptionalArgument<InputObjects.ImageInput>

    public var coverVideo: OptionalArgument<InputObjects.VideoInput>

    public var email: OptionalArgument<String>

    public var name: String

    public var slug: OptionalArgument<String>

    public var storeUrl: OptionalArgument<String>

    public init(
      coverImage: OptionalArgument<InputObjects.ImageInput> = .init(),
      coverVideo: OptionalArgument<InputObjects.VideoInput> = .init(),
      email: OptionalArgument<String> = .init(),
      name: String,
      slug: OptionalArgument<String> = .init(),
      storeUrl: OptionalArgument<String> = .init()
    ) {
      self.coverImage = coverImage
      self.coverVideo = coverVideo
      self.email = email
      self.name = name
      self.slug = slug
      self.storeUrl = storeUrl
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if coverImage.hasValue { try container.encode(coverImage, forKey: .coverImage) }
      if coverVideo.hasValue { try container.encode(coverVideo, forKey: .coverVideo) }
      if email.hasValue { try container.encode(email, forKey: .email) }
      try container.encode(name, forKey: .name)
      if slug.hasValue { try container.encode(slug, forKey: .slug) }
      if storeUrl.hasValue { try container.encode(storeUrl, forKey: .storeUrl) }
    }

    public enum CodingKeys: String, CodingKey {
      case coverImage = "coverImage"
      case coverVideo = "coverVideo"
      case email = "email"
      case name = "name"
      case slug = "slug"
      case storeUrl = "storeUrl"
    }
  }
}
extension InputObjects {
  public struct CreateCheckoutSessionInput: Encodable, Hashable {

    public var artistId: UUID

    public var productId: String

    public init(
      artistId: UUID,
      productId: String
    ) {
      self.artistId = artistId
      self.productId = productId
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      try container.encode(artistId, forKey: .artistId)
      try container.encode(productId, forKey: .productId)
    }

    public enum CodingKeys: String, CodingKey {
      case artistId = "artistId"
      case productId = "productId"
    }
  }
}
extension InputObjects {
  public struct CreatePostInput: Encodable, Hashable {

    public var caption: OptionalArgument<String>

    public var price: OptionalArgument<Decimal>

    public var takenAt: OptionalArgument<Date>

    public var tier: OptionalArgument<Enums.OfferTier>

    public var title: OptionalArgument<String>

    public var uploadIds: [UUID]

    public init(
      caption: OptionalArgument<String> = .init(),
      price: OptionalArgument<Decimal> = .init(),
      takenAt: OptionalArgument<Date> = .init(),
      tier: OptionalArgument<Enums.OfferTier> = .init(),
      title: OptionalArgument<String> = .init(),
      uploadIds: [UUID]
    ) {
      self.caption = caption
      self.price = price
      self.takenAt = takenAt
      self.tier = tier
      self.title = title
      self.uploadIds = uploadIds
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if caption.hasValue { try container.encode(caption, forKey: .caption) }
      if price.hasValue { try container.encode(price, forKey: .price) }
      if takenAt.hasValue { try container.encode(takenAt, forKey: .takenAt) }
      if tier.hasValue { try container.encode(tier, forKey: .tier) }
      if title.hasValue { try container.encode(title, forKey: .title) }
      try container.encode(uploadIds, forKey: .uploadIds)
    }

    public enum CodingKeys: String, CodingKey {
      case caption = "caption"
      case price = "price"
      case takenAt = "takenAt"
      case tier = "tier"
      case title = "title"
      case uploadIds = "uploadIds"
    }
  }
}
extension InputObjects {
  public struct CreateTrackInput: Encodable, Hashable {

    public var caption: OptionalArgument<String>

    public var price: OptionalArgument<Decimal>

    public var sortOrder: OptionalArgument<Int>

    public var tier: OptionalArgument<Enums.OfferTier>

    public var title: String

    public var type: OptionalArgument<Enums.TrackType>

    public var uploadId: UUID

    public init(
      caption: OptionalArgument<String> = .init(),
      price: OptionalArgument<Decimal> = .init(),
      sortOrder: OptionalArgument<Int> = .init(),
      tier: OptionalArgument<Enums.OfferTier> = .init(),
      title: String,
      type: OptionalArgument<Enums.TrackType> = .init(),
      uploadId: UUID
    ) {
      self.caption = caption
      self.price = price
      self.sortOrder = sortOrder
      self.tier = tier
      self.title = title
      self.type = type
      self.uploadId = uploadId
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if caption.hasValue { try container.encode(caption, forKey: .caption) }
      if price.hasValue { try container.encode(price, forKey: .price) }
      if sortOrder.hasValue { try container.encode(sortOrder, forKey: .sortOrder) }
      if tier.hasValue { try container.encode(tier, forKey: .tier) }
      try container.encode(title, forKey: .title)
      if type.hasValue { try container.encode(type, forKey: .type) }
      try container.encode(uploadId, forKey: .uploadId)
    }

    public enum CodingKeys: String, CodingKey {
      case caption = "caption"
      case price = "price"
      case sortOrder = "sortOrder"
      case tier = "tier"
      case title = "title"
      case type = "type"
      case uploadId = "uploadId"
    }
  }
}
extension InputObjects {
  public struct CreateTransactionInput: Encodable, Hashable {

    public var postId: OptionalArgument<UUID>

    public var songId: OptionalArgument<UUID>

    public var trackId: OptionalArgument<UUID>

    public init(
      postId: OptionalArgument<UUID> = .init(),
      songId: OptionalArgument<UUID> = .init(),
      trackId: OptionalArgument<UUID> = .init()
    ) {
      self.postId = postId
      self.songId = songId
      self.trackId = trackId
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if postId.hasValue { try container.encode(postId, forKey: .postId) }
      if songId.hasValue { try container.encode(songId, forKey: .songId) }
      if trackId.hasValue { try container.encode(trackId, forKey: .trackId) }
    }

    public enum CodingKeys: String, CodingKey {
      case postId = "postId"
      case songId = "songId"
      case trackId = "trackId"
    }
  }
}
extension InputObjects {
  public struct GrantEntitlementInput: Encodable, Hashable {

    public var postId: OptionalArgument<UUID>

    public var songId: OptionalArgument<UUID>

    public var trackId: OptionalArgument<UUID>

    public var userId: UUID

    public init(
      postId: OptionalArgument<UUID> = .init(),
      songId: OptionalArgument<UUID> = .init(),
      trackId: OptionalArgument<UUID> = .init(),
      userId: UUID
    ) {
      self.postId = postId
      self.songId = songId
      self.trackId = trackId
      self.userId = userId
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if postId.hasValue { try container.encode(postId, forKey: .postId) }
      if songId.hasValue { try container.encode(songId, forKey: .songId) }
      if trackId.hasValue { try container.encode(trackId, forKey: .trackId) }
      try container.encode(userId, forKey: .userId)
    }

    public enum CodingKeys: String, CodingKey {
      case postId = "postId"
      case songId = "songId"
      case trackId = "trackId"
      case userId = "userId"
    }
  }
}
extension InputObjects {
  public struct ImageInput: Encodable, Hashable {

    public var aspectRatio: Double

    public var path: String

    public init(
      aspectRatio: Double,
      path: String
    ) {
      self.aspectRatio = aspectRatio
      self.path = path
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      try container.encode(aspectRatio, forKey: .aspectRatio)
      try container.encode(path, forKey: .path)
    }

    public enum CodingKeys: String, CodingKey {
      case aspectRatio = "aspectRatio"
      case path = "path"
    }
  }
}
extension InputObjects {
  public struct RevokeEntitlementInput: Encodable, Hashable {

    public var postId: OptionalArgument<UUID>

    public var songId: OptionalArgument<UUID>

    public var trackId: OptionalArgument<UUID>

    public var userId: UUID

    public init(
      postId: OptionalArgument<UUID> = .init(),
      songId: OptionalArgument<UUID> = .init(),
      trackId: OptionalArgument<UUID> = .init(),
      userId: UUID
    ) {
      self.postId = postId
      self.songId = songId
      self.trackId = trackId
      self.userId = userId
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if postId.hasValue { try container.encode(postId, forKey: .postId) }
      if songId.hasValue { try container.encode(songId, forKey: .songId) }
      if trackId.hasValue { try container.encode(trackId, forKey: .trackId) }
      try container.encode(userId, forKey: .userId)
    }

    public enum CodingKeys: String, CodingKey {
      case postId = "postId"
      case songId = "songId"
      case trackId = "trackId"
      case userId = "userId"
    }
  }
}
extension InputObjects {
  public struct SetCoverMediaInput: Encodable, Hashable {

    public var imageId: OptionalArgument<UUID>

    public var videoId: OptionalArgument<UUID>

    public init(
      imageId: OptionalArgument<UUID> = .init(),
      videoId: OptionalArgument<UUID> = .init()
    ) {
      self.imageId = imageId
      self.videoId = videoId
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if imageId.hasValue { try container.encode(imageId, forKey: .imageId) }
      if videoId.hasValue { try container.encode(videoId, forKey: .videoId) }
    }

    public enum CodingKeys: String, CodingKey {
      case imageId = "imageId"
      case videoId = "videoId"
    }
  }
}
extension InputObjects {
  public struct SetProfileMediaInput: Encodable, Hashable {

    public var imageId: OptionalArgument<UUID>

    public var videoId: OptionalArgument<UUID>

    public init(
      imageId: OptionalArgument<UUID> = .init(),
      videoId: OptionalArgument<UUID> = .init()
    ) {
      self.imageId = imageId
      self.videoId = videoId
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if imageId.hasValue { try container.encode(imageId, forKey: .imageId) }
      if videoId.hasValue { try container.encode(videoId, forKey: .videoId) }
    }

    public enum CodingKeys: String, CodingKey {
      case imageId = "imageId"
      case videoId = "videoId"
    }
  }
}
extension InputObjects {
  public struct SongInput: Encodable, Hashable {

    public var coverImage: OptionalArgument<InputObjects.ImageInput>

    public var coverVideo: OptionalArgument<InputObjects.VideoInput>

    public var price: OptionalArgument<Decimal>

    public var slug: OptionalArgument<String>

    public var tier: OptionalArgument<Enums.OfferTier>

    public var title: String

    public init(
      coverImage: OptionalArgument<InputObjects.ImageInput> = .init(),
      coverVideo: OptionalArgument<InputObjects.VideoInput> = .init(),
      price: OptionalArgument<Decimal> = .init(),
      slug: OptionalArgument<String> = .init(),
      tier: OptionalArgument<Enums.OfferTier> = .init(),
      title: String
    ) {
      self.coverImage = coverImage
      self.coverVideo = coverVideo
      self.price = price
      self.slug = slug
      self.tier = tier
      self.title = title
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if coverImage.hasValue { try container.encode(coverImage, forKey: .coverImage) }
      if coverVideo.hasValue { try container.encode(coverVideo, forKey: .coverVideo) }
      if price.hasValue { try container.encode(price, forKey: .price) }
      if slug.hasValue { try container.encode(slug, forKey: .slug) }
      if tier.hasValue { try container.encode(tier, forKey: .tier) }
      try container.encode(title, forKey: .title)
    }

    public enum CodingKeys: String, CodingKey {
      case coverImage = "coverImage"
      case coverVideo = "coverVideo"
      case price = "price"
      case slug = "slug"
      case tier = "tier"
      case title = "title"
    }
  }
}
extension InputObjects {
  public struct UpdateArtistInput: Encodable, Hashable {

    public var coverImage: OptionalArgument<InputObjects.ImageInput>

    public var coverVideo: OptionalArgument<InputObjects.VideoInput>

    public var email: OptionalArgument<String>

    public var name: String

    public var storeUrl: OptionalArgument<String>

    public init(
      coverImage: OptionalArgument<InputObjects.ImageInput> = .init(),
      coverVideo: OptionalArgument<InputObjects.VideoInput> = .init(),
      email: OptionalArgument<String> = .init(),
      name: String,
      storeUrl: OptionalArgument<String> = .init()
    ) {
      self.coverImage = coverImage
      self.coverVideo = coverVideo
      self.email = email
      self.name = name
      self.storeUrl = storeUrl
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if coverImage.hasValue { try container.encode(coverImage, forKey: .coverImage) }
      if coverVideo.hasValue { try container.encode(coverVideo, forKey: .coverVideo) }
      if email.hasValue { try container.encode(email, forKey: .email) }
      try container.encode(name, forKey: .name)
      if storeUrl.hasValue { try container.encode(storeUrl, forKey: .storeUrl) }
    }

    public enum CodingKeys: String, CodingKey {
      case coverImage = "coverImage"
      case coverVideo = "coverVideo"
      case email = "email"
      case name = "name"
      case storeUrl = "storeUrl"
    }
  }
}
extension InputObjects {
  public struct UpdateFanProfileInput: Encodable, Hashable {

    public var birthday: OptionalArgument<Date>

    public var email: OptionalArgument<String>

    public var location: OptionalArgument<String>

    public var phone: OptionalArgument<String>

    public init(
      birthday: OptionalArgument<Date> = .init(),
      email: OptionalArgument<String> = .init(),
      location: OptionalArgument<String> = .init(),
      phone: OptionalArgument<String> = .init()
    ) {
      self.birthday = birthday
      self.email = email
      self.location = location
      self.phone = phone
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if birthday.hasValue { try container.encode(birthday, forKey: .birthday) }
      if email.hasValue { try container.encode(email, forKey: .email) }
      if location.hasValue { try container.encode(location, forKey: .location) }
      if phone.hasValue { try container.encode(phone, forKey: .phone) }
    }

    public enum CodingKeys: String, CodingKey {
      case birthday = "birthday"
      case email = "email"
      case location = "location"
      case phone = "phone"
    }
  }
}
extension InputObjects {
  public struct UpdatePostInput: Encodable, Hashable {

    public var caption: OptionalArgument<String>

    public var price: OptionalArgument<Decimal>

    public var takenAt: OptionalArgument<Date>

    public var tier: OptionalArgument<Enums.OfferTier>

    public var title: OptionalArgument<String>

    public init(
      caption: OptionalArgument<String> = .init(),
      price: OptionalArgument<Decimal> = .init(),
      takenAt: OptionalArgument<Date> = .init(),
      tier: OptionalArgument<Enums.OfferTier> = .init(),
      title: OptionalArgument<String> = .init()
    ) {
      self.caption = caption
      self.price = price
      self.takenAt = takenAt
      self.tier = tier
      self.title = title
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if caption.hasValue { try container.encode(caption, forKey: .caption) }
      if price.hasValue { try container.encode(price, forKey: .price) }
      if takenAt.hasValue { try container.encode(takenAt, forKey: .takenAt) }
      if tier.hasValue { try container.encode(tier, forKey: .tier) }
      if title.hasValue { try container.encode(title, forKey: .title) }
    }

    public enum CodingKeys: String, CodingKey {
      case caption = "caption"
      case price = "price"
      case takenAt = "takenAt"
      case tier = "tier"
      case title = "title"
    }
  }
}
extension InputObjects {
  public struct UpdateSongInput: Encodable, Hashable {

    public var price: OptionalArgument<Decimal>

    public var status: OptionalArgument<Enums.SongStatus>

    public var tier: OptionalArgument<Enums.OfferTier>

    public var title: OptionalArgument<String>

    public init(
      price: OptionalArgument<Decimal> = .init(),
      status: OptionalArgument<Enums.SongStatus> = .init(),
      tier: OptionalArgument<Enums.OfferTier> = .init(),
      title: OptionalArgument<String> = .init()
    ) {
      self.price = price
      self.status = status
      self.tier = tier
      self.title = title
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if price.hasValue { try container.encode(price, forKey: .price) }
      if status.hasValue { try container.encode(status, forKey: .status) }
      if tier.hasValue { try container.encode(tier, forKey: .tier) }
      if title.hasValue { try container.encode(title, forKey: .title) }
    }

    public enum CodingKeys: String, CodingKey {
      case price = "price"
      case status = "status"
      case tier = "tier"
      case title = "title"
    }
  }
}
extension InputObjects {
  public struct UpdateTrackInput: Encodable, Hashable {

    public var caption: OptionalArgument<String>

    public var price: OptionalArgument<Decimal>

    public var sortOrder: OptionalArgument<Int>

    public var tier: OptionalArgument<Enums.OfferTier>

    public var title: OptionalArgument<String>

    public var type: OptionalArgument<Enums.TrackType>

    public init(
      caption: OptionalArgument<String> = .init(),
      price: OptionalArgument<Decimal> = .init(),
      sortOrder: OptionalArgument<Int> = .init(),
      tier: OptionalArgument<Enums.OfferTier> = .init(),
      title: OptionalArgument<String> = .init(),
      type: OptionalArgument<Enums.TrackType> = .init()
    ) {
      self.caption = caption
      self.price = price
      self.sortOrder = sortOrder
      self.tier = tier
      self.title = title
      self.type = type
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      if caption.hasValue { try container.encode(caption, forKey: .caption) }
      if price.hasValue { try container.encode(price, forKey: .price) }
      if sortOrder.hasValue { try container.encode(sortOrder, forKey: .sortOrder) }
      if tier.hasValue { try container.encode(tier, forKey: .tier) }
      if title.hasValue { try container.encode(title, forKey: .title) }
      if type.hasValue { try container.encode(type, forKey: .type) }
    }

    public enum CodingKeys: String, CodingKey {
      case caption = "caption"
      case price = "price"
      case sortOrder = "sortOrder"
      case tier = "tier"
      case title = "title"
      case type = "type"
    }
  }
}
extension InputObjects {
  public struct UploadInput: Encodable, Hashable {

    public var contentType: String

    public var fileExtension: String

    public var filename: String

    public var sourcePath: String

    public init(
      contentType: String,
      fileExtension: String,
      filename: String,
      sourcePath: String
    ) {
      self.contentType = contentType
      self.fileExtension = fileExtension
      self.filename = filename
      self.sourcePath = sourcePath
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      try container.encode(contentType, forKey: .contentType)
      try container.encode(fileExtension, forKey: .fileExtension)
      try container.encode(filename, forKey: .filename)
      try container.encode(sourcePath, forKey: .sourcePath)
    }

    public enum CodingKeys: String, CodingKey {
      case contentType = "contentType"
      case fileExtension = "fileExtension"
      case filename = "filename"
      case sourcePath = "sourcePath"
    }
  }
}
extension InputObjects {
  public struct VideoInput: Encodable, Hashable {

    public var aspectRatio: Double

    public var duration: Int

    public var path: String

    public var poster: InputObjects.ImageInput

    public init(
      aspectRatio: Double,
      duration: Int,
      path: String,
      poster: InputObjects.ImageInput
    ) {
      self.aspectRatio = aspectRatio
      self.duration = duration
      self.path = path
      self.poster = poster
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.container(keyedBy: CodingKeys.self)
      try container.encode(aspectRatio, forKey: .aspectRatio)
      try container.encode(duration, forKey: .duration)
      try container.encode(path, forKey: .path)
      try container.encode(poster, forKey: .poster)
    }

    public enum CodingKeys: String, CodingKey {
      case aspectRatio = "aspectRatio"
      case duration = "duration"
      case path = "path"
      case poster = "poster"
    }
  }
}