import Alamofire
import Configuration
import GraphQLClient
import Models
import StoreKit
import SwiftUI
import UniformTypeIdentifiers

struct ArtistShareView: View {
  var urls: [URL]
  var currentUser: User
  var memberOf: [Artist]
  var onComplete: () -> Void = {}
  var onCancel: () -> Void = {}
  var onError: () -> Void = {}
  var postService: PostRepository = PostService()
  var trackService: TrackRepository = TrackService()
  var uploadService: UploadRepository = UploadService()
  var userService: UserRepository = UserService()

  private func files(ofType types: UTType...) -> [URL] {
    urls.filter { url in
      types.contains(where: { t in
        url.conformsTo(type: t)
      })
    }
  }

  private var songs: [Song] {
    let artist = currentUser.memberOf.first(where: { $0.id == selectedArtistID })
    guard let artist = artist else { return [] }
    return artist.songs
  }

  private var selectedArtist: Artist? {
    memberOf.first(where: { $0.id == selectedArtistID })
  }

  private let rows = [GridItem(.fixed(120))]

  @State private var trackInputs: [Track.Input] = []
  @State private var postInput: Post.Input = .init(urls: [])
  @State private var uploads: [URL: Upload] = [:]
  @State private var selectedArtistID: UUID
  @State private var selectedSongID: UUID
  @State private var isPosting = false
  @State private var isPresentingPostFailure = false
  @State private var createdPost: Post?
  // True once any track or the post was created. The destination pickers
  // freeze at that point: retrying under a different artist/project would
  // silently split one share across projects.
  @State private var hasCreatedContent = false
  @State var isLoading: Bool = false
  @State private var sellingTerms: SellingTerms?
  @State private var isUSStorefront = false

  private var failureAlertTitle: String {
    hasCreatedContent ? "Some items were not shared." : "Your post was not shared."
  }

  private var failureAlertMessage: String {
    if hasCreatedContent {
      return "Part of your share is already live and will not be duplicated. Check your connection, then tap Post to retry the rest."
    }
    return "Check your connection, then tap Post to try again."
  }

  init(urls: [URL], currentUser: User, onComplete: @escaping () -> Void, onCancel: @escaping () -> Void) {
    self.urls = urls
    self.currentUser = currentUser
    self.memberOf = currentUser.memberOf.filter { $0.songs.count > 0 }
    self.onComplete = onComplete
    self.onCancel = onCancel
    self._selectedArtistID = State(initialValue: memberOf.first!.id)
    self._selectedSongID = State(initialValue: memberOf.first!.songs.first!.id)
    self._trackInputs = State(initialValue: files(ofType: .audio).map { Track.Input(url: $0) })
    self._postInput = State(initialValue: Post.Input(urls: files(ofType: .image, .movie)))
  }

  func handleCreateTracks(songID: UUID) async -> [Track] {
    var tracks: [Track] = []
    var createdInputIDs: [Track.Input.ID] = []

    // Iterate a snapshot: trackInputs can shrink while requests are in flight.
    for input in trackInputs {
      var input = input
      guard let upload = uploads[input.url] else { continue }
      input.upload = uploads[input.url]

      if input.title.isEmpty {
        input.title = upload.filename
      }

      if let track = await trackService.createTrack(
        songID: songID,
        input: input
      ) {
        tracks.append(track)
        createdInputIDs.append(input.id)
      }
    }

    // Drop inputs that were created, so a retry after a partial failure
    // doesn't create the same tracks twice.
    trackInputs.removeAll { createdInputIDs.contains($0.id) }

    return tracks
  }

  func handleCreatePost(songID: UUID, artistID: UUID) async -> Post? {
    postInput.uploads = postInput.fileURLs.compactMap { uploads[$0] }

    // Every selected file needs an upload record. A partial set would create
    // a post that silently drops some of the media the user selected.
    guard !postInput.uploads.isEmpty,
          postInput.uploads.count == postInput.fileURLs.count
    else { return nil }

    return await postService.createPost(
      songID: songID,
      artistID: artistID,
      input: postInput
    )
  }


  var body: some View {
    VStack {
      Form {
        Section {
          Picker("Artist", selection: $selectedArtistID) {
            ForEach(memberOf.filter { $0.songs.count > 0 }) { artist in
              Text(artist.name).tag(artist.id)
            }
          }
          .pickerStyle(.navigationLink)
          .disabled(hasCreatedContent || isPosting)

          Picker("Project", selection: $selectedSongID) {
            ForEach(songs) { song in
              Text(song.title).tag(song.id)
            }
          }
          .pickerStyle(.navigationLink)
          .disabled(hasCreatedContent || isPosting)
        }

        if !files(ofType: .image, .movie).isEmpty {
          Section {
            TextField("Caption", text: $postInput.caption, axis: .vertical)
              .lineLimit(3 ... 5)
              // The post is created at most once, so caption edits after it
              // exists (a retry with tracks remaining) would be discarded.
              // Freeze the field like the destination pickers.
              .disabled(createdPost != nil || isPosting)
          }

          if let artist = selectedArtist {
            // Frozen by the same rule as the caption: the post is created at
            // most once, so a price change after that would be discarded.
            SellSection(
              price: $postInput.price,
              artist: artist,
              terms: sellingTerms,
              isUSStorefront: isUSStorefront,
              isDisabled: createdPost != nil || isPosting
            )
          }

          Section {
            ScrollView(.horizontal) {
              LazyHGrid(rows: rows, spacing: 16) {
                ForEach(urls, id: \.self) { url in
                  if url.conformsTo(type: .movie) {
                    VideoPreview(url: url)
                  } else if url.conformsTo(type: .image) {
                    Thumbnail(url: url)
                  }
                }
              }
            }
          }
          .padding(20)
          .listRowInsets(EdgeInsets())
        }

        if trackInputs.count > 0 {
          Section(
            content: {
              ForEach($trackInputs) { $t in
                if t.url.conformsTo(type: .audio) {
                  NavigationLink("\(t.title.count > 0 ? t.title : t.filename)") {
                    TrackFormView(
                      input: $t,
                      artist: selectedArtist,
                      sellingTerms: sellingTerms,
                      isUSStorefront: isUSStorefront
                    )
                  }
                }
              }
            },
            header: {
              Text("Tap each track to edit the post")
            }
          )
          // A submission removes created inputs from trackInputs. An open
          // TrackFormView would keep an array-backed binding to a removed
          // element and crash on its next render, so block editing while a
          // submission is in flight.
          .disabled(isPosting)
        }
      }
      .formStyle(.grouped)
    }
    .toolbar {
      ToolbarItem(placement: .topBarLeading) {
        Button("Cancel") {
          onCancel()
        }
      }
      ToolbarItem(placement: .principal) {
        VStack {
          Text("Share on \(ProductInfo.displayName)")
            .font(.system(size: 16, weight: .bold))
        }
      }
      ToolbarItem(placement: .topBarTrailing) {
        Button {
          // One submission at a time: a second tap mid-flight would submit
          // the same tracks again and mutate trackInputs under the first task.
          guard !isPosting else { return }
          isPosting = true

          // Snapshot the destination before the first await so a picker
          // change mid-submission cannot split the share across projects.
          let destinationSongID = selectedSongID
          let destinationArtistID = selectedArtistID

          Task {
            defer { isPosting = false }

            // A failed or partial upload-creation call on appear may have left
            // records missing; give them another chance before posting.
            await ensureUploads()

            let createdTracks = await handleCreateTracks(songID: destinationSongID)

            // Create the post at most once: a retry after a failed track
            // must not create a duplicate of an already-created post.
            if createdPost == nil {
              createdPost = await handleCreatePost(songID: destinationSongID, artistID: destinationArtistID)
            }

            if !createdTracks.isEmpty || createdPost != nil {
              hasCreatedContent = true
            }

            let tracksRemaining = !trackInputs.isEmpty
            let postFailed = !postInput.fileURLs.isEmpty && createdPost == nil

            // Only dismiss when everything the user shared was created.
            // Dismissing on failure silently threw the post away.
            if tracksRemaining || postFailed {
              isPresentingPostFailure = true
            } else {
              onComplete()
            }
          }
        } label: {
          isPosting ? AnyView(ProgressView()) : AnyView(Text("Post"))
        }
        .buttonStyle(.borderedProminent)
        .disabled(isLoading || isPosting)
      }
    }
    .alert(
      failureAlertTitle, isPresented: $isPresentingPostFailure,
      actions: {
        Button("Ok", role: .cancel) {}
      },
      message: {
        Text(failureAlertMessage)
      }
    )
    .onChange(of: selectedArtistID) { _ in
      self.selectedSongID = self.songs.first!.id

      // A price set for an artist on the plan must not ride along to one
      // without it: the server would refuse the share.
      if selectedArtist?.commerceEnabled != true {
        postInput.price = nil
        for index in trackInputs.indices {
          trackInputs[index].price = nil
        }
      }
    }
    .onAppear {
      Task {
        await ensureUploads()
      }
    }
    .task {
      // No storefront (for example, no App Store account) counts as not US.
      isUSStorefront = await Storefront.current?.countryCode == "USA"
      sellingTerms = await userService.sellingTerms()
    }
  }

  func ensureUploads() async {
    // Create upload records for any files that still lack one — the first
    // attempt, or the files a partial/failed earlier attempt missed. Only the
    // newly created records start a transfer, so files already uploading are
    // not restarted.
    let missing = urls.filter { uploads[$0] == nil }
    guard !missing.isEmpty else { return }

    isLoading = true
    let created = await uploadService.createUploads(files: missing)
    uploads.merge(created) { _, new in new }
    created.forEach { _, file in
      print("uploading: \(file)")
      uploadService.uploadInBackground(upload: file)
    }
    isLoading = false
  }
}
