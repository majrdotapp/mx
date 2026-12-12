import { Editor } from '@tiptap/core'
import { NodeViewContent, NodeViewWrapper } from '@tiptap/react'

import { classNames } from 'src/lib/util'

interface SectionViewProps {
  editor: Editor
  node: any
}

const wrapLabel = (label) => `[${label}]`

const SectionView = ({ editor, node }: SectionViewProps) => {
  return (
    <NodeViewWrapper
      className={classNames(
        'section',
        'mb-4',
        node?.attrs?.label?.toLowerCase()
      )}
    >
      {node.attrs.label && (
        <span className="font-mono text-xs" contentEditable={false}>
          {wrapLabel(node.attrs.label)}
        </span>
      )}

      <NodeViewContent className="section-content rounded-md bg-gray-100 px-2 py-1" />
    </NodeViewWrapper>
  )
}

export default SectionView
