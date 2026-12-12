import { useEffect, useState } from 'react'

import { Editor } from '@tiptap/react'
import { TextSelection } from 'prosemirror-state'

import { classNames } from 'src/lib/util'

import { CommentaryType } from './extensions/commentary'
import LyricCommentary from './LyricCommentary'

export interface SelectionContextMenuProps {
  editor: Editor
  open: boolean
  tracks: [any]
  onClose: () => void
}

function SelectionContextMenu({
  editor,
  open,
  tracks,
  onClose,
}: SelectionContextMenuProps) {
  let selectedText: string

  const handleClose = () => {
    // clear selection
    const [$start, $end] = [
      editor?.state?.doc?.resolve(0),
      editor?.state?.doc?.resolve(0),
    ]

    editor?.view?.dispatch?.(
      editor?.state?.tr.setSelection(new TextSelection($start, $end))
    )
    onClose()
  }

  if (!editor) {
    return null
  }

  if (editor?.state?.selection) {
    const { from, to, empty } = editor.state.selection
    selectedText = editor?.state?.doc.textBetween(from, to, ' ')
  }

  return (
    <div
      className={classNames(
        'fixed right-[350px] top-1/3 transition-all duration-500 ease-in-out',
        !open && 'opacity-0',
        open && 'opacity-100'
      )}
    >
      <LyricCommentary
        initialValue={editor.getAttributes('commentary') as CommentaryType}
        onSubmit={(data) => {
          editor?.chain().setCommentary(data).run()
        }}
        canDelete={editor?.isActive('commentary')}
        onDelete={() => {
          editor?.chain().unsetCommentary().run()
        }}
        onClose={handleClose}
        media={tracks.filter((track) => track.type === 'LYRIC_COMMENTARY')}
      />
    </div>
  )
}

export default SelectionContextMenu
