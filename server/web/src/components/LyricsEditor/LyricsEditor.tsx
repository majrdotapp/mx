import { useEffect, useState } from 'react'

import { isTextSelection } from '@tiptap/core'
import { Bold } from '@tiptap/extension-bold'
import Focus from '@tiptap/extension-focus'
import HardBreak from '@tiptap/extension-hard-break'
import Highlight from '@tiptap/extension-highlight'
import { History } from '@tiptap/extension-history'
import { Italic } from '@tiptap/extension-italic'
import { Placeholder } from '@tiptap/extension-placeholder'
import { Strike } from '@tiptap/extension-strike'
import { Text } from '@tiptap/extension-text'
import { Underline } from '@tiptap/extension-underline'
import { EditorContent, useEditor } from '@tiptap/react'

import Commentary from './extensions/commentary'
import LyricsDocument from './extensions/document'
import Section from './extensions/section/section'
import FormattingBar from './FormattingBar'

function LyricsEditor({ song, onUpdate, onSelectionChange }) {
  const editor = useEditor({
    extensions: [
      LyricsDocument,
      Commentary,
      Section,
      Text,
      HardBreak,
      Bold,
      Italic,
      Underline,
      Highlight,
      Strike,
      History,
      Focus.configure({
        className: 'has-focus',
        mode: 'deepest',
      }),
      Placeholder.configure({
        placeholder: 'Get started by copying in lyrics, or just start typing.',
      }),
    ],
    async onUpdate({ editor }) {
      const doc = editor.getJSON()
      await onUpdate({ variables: { songId: song.id, input: doc } })
    },
    editorProps: {
      attributes: {
        class: 'bg-gray-50',
      },
    },
    content: song.lyricsDocument,
  })

  window.editor = editor

  useEffect(() => {
    if (!editor?.view?.state?.selection) return
    const { view } = editor
    const { state } = view
    const { doc, selection } = state
    const { ranges } = selection
    const { empty } = selection

    // Sometimes it's not enough to check for `empty`
    // Also for text length of 0
    const from = Math.min(...ranges.map((range) => range.$from.pos))
    const to = Math.max(...ranges.map((range) => range.$to.pos))
    const isEmptyTextBlock =
      !doc.textBetween(from, to).length && isTextSelection(state.selection)

    if (empty || isEmptyTextBlock) {
      return onSelectionChange(null)
    }

    const selectedText = editor?.state?.doc.textBetween(from, to, ' ')
    onSelectionChange(editor.getAttributes('commentary'))
  }, [editor?.view?.state?.selection])

  return (
    <div className="flex flex-col bg-gray-50 p-6 pt-2">
      <FormattingBar editor={editor} />
      <EditorContent editor={editor} />
    </div>
  )
}

export default LyricsEditor
