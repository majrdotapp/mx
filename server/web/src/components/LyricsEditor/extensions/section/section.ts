import { mergeAttributes } from '@tiptap/core'
import { Paragraph, ParagraphOptions } from '@tiptap/extension-paragraph'
import { Plugin } from '@tiptap/pm/state'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { Fragment, Node, ResolvedPos, Slice } from 'prosemirror-model'

import SectionView from './SectionView'

export interface SectionOptions extends ParagraphOptions {
  labels: string[]
  HTMLAttributes: Record<string, any>
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    section: {
      /**
       * Set a section label
       */
      setSectionLabel: (attributes: { label: string | null }) => ReturnType
    }
  }
}

const Section = Paragraph.extend<SectionOptions>({
  name: 'section',
  defining: true,
  content: 'inline*',
  // code: true,
  addOptions() {
    return {
      labels: ['chorus', 'verse'],
      HTMLAttributes: {},
    }
  },
  addAttributes() {
    return {
      label: {
        default: null,
        parseHTML: (element) => element.dataset.label,
        renderHTML: (attributes) => ({
          'data-label': attributes.label,
        }),
      },
    }
  },
  parseHTML() {
    return [
      {
        tag: 'p',
      },
      {
        tag: 'section',
      },
    ]
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'section',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes),
      0,
    ]
  },
  addCommands() {
    return {
      setSectionLabel:
        (attributes) =>
        ({ commands }) => {
          if (
            attributes.label &&
            !this.options.labels.includes(attributes.label)
          ) {
            return false
          }

          // toggle label if it is already set
          if (attributes.label === this.editor.getAttributes(this.type).label) {
            attributes.label = null
          }
          return commands.updateAttributes(this.name, attributes)
        },
    }
  },
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { hardBreak, section } = editor.schema.nodes

        return editor
          .chain()
          .command(({ tr, state }) => {
            // two consecutive line breaks creates a new section
            const { $from } = state.selection

            // if the node before the cursor is not a hardBreak, insert a hardBreak
            if ($from.nodeBefore?.type !== hardBreak) {
              tr.replaceSelectionWith(hardBreak.create()).scrollIntoView()
              return true
            }

            // if the node before the cursor is a hardBreak, replace it with a section
            tr.delete($from.pos - $from.nodeBefore.nodeSize, $from.pos)
              .replaceSelectionWith(section.create())
              .scrollIntoView()

            return true
          })
          .run()
      },
    }
  },
  addNodeView() {
    return ReactNodeViewRenderer(SectionView)
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          clipboardTextParser(text: string, $context: ResolvedPos) {
            const nodes = text.split(/(?:\r\n?|\n){2,}/).map((section) =>
              Node.fromJSON($context.doc.type.schema, {
                type: 'section',
                content: section?.length
                  ? [{ type: 'text', text: section }]
                  : undefined,
              })
            )

            const fragment = Fragment.fromArray(nodes)
            return Slice.maxOpen(fragment)
          },
        },
      }),
    ]
  },
})

export default Section
