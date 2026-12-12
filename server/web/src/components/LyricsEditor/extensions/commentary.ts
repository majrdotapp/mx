/* eslint-disable import/no-extraneous-dependencies */
import { getMarkRange, Mark, mergeAttributes } from '@tiptap/react'
import { Plugin, TextSelection } from 'prosemirror-state'

export type CommentaryType = {
  text: string
  tracks?: { audioId: string; title: string }[]
}

export interface CommentaryOptions {
  HTMLAttributes: Record<string, any>
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    comment: {
      /**
       * Set a comment mark
       */
      setCommentary: ({ text, tracks }: CommentaryType) => ReturnType
      /**
       * Toggle a comment mark
       */
      toggleCommentary: () => ReturnType
      /**
       * Unset a comment mark
       */
      unsetCommentary: () => ReturnType
    }
  }
}

export const Commentary = Mark.create<CommentaryOptions>({
  name: 'commentary',
  inclusive: false,

  addOptions() {
    return {
      HTMLAttributes: {},
    }
  },

  addAttributes() {
    return {
      text: {
        default: null,
        parseHTML: (el) =>
          (el as HTMLSpanElement).getAttribute('data-commentary-text'),
        renderHTML: (attrs) => {
          return {
            'data-commentary-text': attrs.text,
          }
        },
      },
      tracks: {
        default: null,
        parseHTML: (el) => {
          try {
            return JSON.parse(
              (el as HTMLSpanElement).getAttribute('data-commentary-tracks')
            )
          } catch (error) {
            return null
          }
        },
        renderHTML: (attrs) => {
          return {
            'data-commentary-tracks': JSON.stringify(attrs.tracks),
          }
        },
      },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-commentary-text]',
        getAttrs: (el) =>
          !!(el as HTMLSpanElement)
            .getAttribute('data-commentary-text')
            ?.trim() && null,
      },
      {
        tag: 'span[data-commentary-tracks]',
        getAttrs: (el) =>
          !!(el as HTMLSpanElement)
            .getAttribute('data-commentary-tracks')
            ?.trim() && null,
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      {
        ...mergeAttributes(this.options.HTMLAttributes, HTMLAttributes),
        ...{ 'data-commentary': true },
      },
      0,
    ]
  },

  addCommands() {
    return {
      setCommentary:
        ({ text, tracks }) =>
        ({ commands }) =>
          commands.setMark('commentary', { text, tracks }),
      toggleCommentary:
        () =>
        ({ commands }) =>
          commands.toggleMark('commentary'),
      unsetCommentary:
        () =>
        ({ commands }) =>
          commands.unsetMark('commentary'),
    }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleClick(view, pos) {
            const { schema, doc, tr } = view.state

            const range = getMarkRange(
              doc.resolve(pos),
              schema.marks.commentary
            )

            if (!range) {
              view.dispatch(
                tr.setSelection(new TextSelection(doc.resolve(pos)))
              )
              return false
            }

            const [$start, $end] = [
              doc.resolve(range.from),
              doc.resolve(range.to),
            ]

            view.dispatch(tr.setSelection(new TextSelection($start, $end)))

            return true
          },
        },
      }),
    ]
  },
})

export default Commentary
