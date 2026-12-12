import dns from 'dns'

import type { UserConfig } from 'vite'
import { defineConfig } from 'vite'

// See: https://vitejs.dev/config/server-options.html#server-host
// So that Vite will load on local instead of 127.0.0.1
dns.setDefaultResultOrder('verbatim')

import redwood from '@redwoodjs/vite'

const viteConfig: UserConfig = {
  plugins: [
    redwood(),
    // Custom plugin to load markdown files
    {
      name: 'markdown-loader',
      transform(code, id) {
        if (id.slice(-3) === '.md') {
          return `export default ${JSON.stringify(code)};`
        }
      },
    },
  ],
  // Bundle every package that the pages import when the dev server starts.
  // Redwood loads pages on demand, so without this list Vite finds these
  // packages only when a page first opens. It then bundles them again and
  // reloads, and the open page fails first ("Invalid hook call", "Outdated
  // Optimize Dep"). Add a package here when a page starts to import it.
  optimizeDeps: {
    include: [
      '@apollo/client',
      '@apollo/client/link/error',
      '@headlessui/react',
      '@heroicons/react/20/solid',
      '@radix-ui/react-avatar',
      '@radix-ui/react-dialog',
      '@radix-ui/react-dropdown-menu',
      '@radix-ui/react-label',
      '@radix-ui/react-select',
      '@radix-ui/react-separator',
      '@radix-ui/react-slot',
      '@sentry/react',
      '@supabase/supabase-js',
      '@tiptap/core',
      '@tiptap/extension-bold',
      '@tiptap/extension-document',
      '@tiptap/extension-focus',
      '@tiptap/extension-hard-break',
      '@tiptap/extension-highlight',
      '@tiptap/extension-history',
      '@tiptap/extension-italic',
      '@tiptap/extension-paragraph',
      '@tiptap/extension-placeholder',
      '@tiptap/extension-strike',
      '@tiptap/extension-text',
      '@tiptap/extension-underline',
      '@tiptap/pm/state',
      '@tiptap/react',
      'class-variance-authority',
      'classnames',
      'clsx',
      'dayjs',
      'dayjs/plugin/advancedFormat',
      'dayjs/plugin/utc',
      'debounce',
      'decimal.js',
      'export-to-csv',
      'hast-util-raw',
      'libphonenumber-js',
      'lucide-react',
      'prosemirror-model',
      'prosemirror-state',
      'react-hook-form',
      'react-markdown',
      'react-phone-number-input/input',
      'react-s3-uploader',
      'recharts',
      'remark-gfm',
      'tailwind-merge',
    ],
  },
}

export default defineConfig(viteConfig)
