import Foundation
import SwiftUI

public struct CarouselCollectionView<T: Equatable, Content: View>: UIViewRepresentable {
  private let cellReuseID = "cell"
  
  public var items: [T]
  public var prefetchItem: ((T) -> Void)?
  public let spacing: CGFloat
  public let cellWidth: CGFloat
  public let cellHeight: CGFloat
  public let zoomFactor: CGFloat
  
  @Binding public var currentIndex: Int
  @ViewBuilder public let content: (T) -> Content
  
  public init(
    items: [T],
    currentIndex: Binding<Int>,
    prefetchItem: ((T) -> Void)? = nil,
    cellWidth: CGFloat = 100,
    cellHeight: CGFloat = 100,
    spacing: CGFloat = 50,
    zoomFactor: CGFloat = 0.3,
    @ViewBuilder content: @escaping (T) -> Content
  ) {
    self.items = items
    self._currentIndex = currentIndex
    self.prefetchItem = prefetchItem
    self.cellWidth = cellWidth
    self.cellHeight = cellHeight
    self.spacing = spacing
    self.zoomFactor = zoomFactor
    self.content = content
  }
  
  public func scrollToIndex(_ collectionView: UICollectionView, atIndex index: Int, animated: Bool = false) {
    print("CarouselCollectionView scrollToIndex")
    DispatchQueue.main.async {
      collectionView.scrollToItem(
        at: IndexPath(item: index, section: 0),
        at: .centeredHorizontally, animated: animated
      )
    }
  }
  
  public func makeUIView(context: Context) -> some UIView {
    let layout = ZoomAndSnapFlowLayout(zoomFactor: zoomFactor)
    layout.headerReferenceSize = .zero
    layout.scrollDirection = .horizontal
    layout.minimumLineSpacing = spacing
    layout.itemSize = CGSize(width: cellWidth, height: cellHeight)
    
    let collectionView = UICollectionView(frame: .zero, collectionViewLayout: layout)
    
    collectionView.register(UICollectionViewCell.self, forCellWithReuseIdentifier: cellReuseID)
    
    collectionView.dataSource = context.coordinator
    collectionView.delegate = context.coordinator
    collectionView.prefetchDataSource = context.coordinator
    collectionView.decelerationRate = .fast
    collectionView.alwaysBounceHorizontal = true
    collectionView.showsHorizontalScrollIndicator = false
    collectionView.contentInsetAdjustmentBehavior = .never
    collectionView.backgroundColor = .clear
    
    layout.prepare()
    layout.invalidateLayout()
    
    return collectionView
  }
  
  public func updateUIView(_ uiView: UIViewType, context: Context) {
    guard let collectionView = uiView as? UICollectionView else { return }
    // scroll to currentIndex if the change originated externally
    if !context.coordinator.isDragging {
      scrollToIndex(collectionView, atIndex: currentIndex, animated: true)
    }
    
    if context.coordinator.items != items {
      print("CarouselCollectionView updateUIViewController")
      context.coordinator.items = items
      collectionView.reloadData()
      scrollToIndex(collectionView, atIndex: 0, animated: false)
    }
  }

  public func makeCoordinator() -> Coordinator {
    print("CarouselCollectionView makeCoordinator")
    return Coordinator(self, items: items)
  }
}

public extension CarouselCollectionView {
  class Coordinator: NSObject, UICollectionViewDelegate, UICollectionViewDataSource, UICollectionViewDataSourcePrefetching {
    var parent: CarouselCollectionView
    var items: [T]
    var isDragging = false
    
    func updateCurrentIndex(_ collectionView: UICollectionView) {
      let visibleRect = CGRect(origin: collectionView.contentOffset, size: collectionView.bounds.size)
      let visiblePoint = CGPoint(x: visibleRect.midX, y: visibleRect.midY)
      let visibleIndexPath = collectionView.indexPathForItem(at: visiblePoint)
      
      if let idx = visibleIndexPath?.row {
        parent.currentIndex = idx
      }
    }
    
    public func scrollViewWillBeginDragging(_ scrollView: UIScrollView) {
      isDragging = true
    }
    
    public func scrollViewDidEndDecelerating(_ scrollView: UIScrollView) {
      isDragging = false
    }
    
    public func scrollViewDidScroll(_ scrollView: UIScrollView) {
      // update the currentIndex based on scroll offset, but only if we're being dragged.
      // this allows us to update the currentIndex as early as possible while dragging,
      // while also preventing a feedback loop if the currentIndex was updated externally.
      // in the latter case, we isDrragging should be false and we allow the scrollToIndex
      // animation time to finish
      if isDragging {
        updateCurrentIndex(scrollView as! UICollectionView)
      }
    }
    
    public func collectionView(_ collectionView: UICollectionView, numberOfItemsInSection section: Int) -> Int {
      items.count
    }
    
    public func collectionView(_ collectionView: UICollectionView, cellForItemAt indexPath: IndexPath) -> UICollectionViewCell {
      let cell = collectionView.dequeueReusableCell(
        withReuseIdentifier: parent.cellReuseID,
        for: indexPath
      )
      
      let item = items[indexPath.row]
      
      cell.contentConfiguration = UIHostingConfiguration { parent.content(item) }

      return cell
    }
    
    public func collectionView(_ collectionView: UICollectionView, prefetchItemsAt indexPaths: [IndexPath]) {
      print("CarouselCollectionView prefetchItemsAt \(indexPaths))")
      indexPaths
        .map { $0.row }
        .compactMap { items[$0] }
        .forEach { parent.prefetchItem?($0) }
    }
    
    public init(_ parent: CarouselCollectionView, items: [T]) {
      self.parent = parent
      self.items = items
    }
  }
}
