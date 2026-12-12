import { raw as parseRawHTML } from 'hast-util-raw'
import MajrLogo from 'public/images/majr_logo.png'
import termsOfUse from 'public/markdown/tou.md'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

import { Link, routes } from '@redwoodjs/router'
import { MetaTags } from '@redwoodjs/web'

const TermsOfUsePage = () => {
  const rehypeRawHtmlParserPlugin = (options) => {
    return (tree, file) => {
      const children = tree.children.map((child) =>
        child.type === 'raw' ? parseRawHTML(child, file, options) : child
      )

      return { ...tree, children }
    }
  }

  return (
    <>
      <MetaTags title="TermsOfUse" description="TermsOfUse page" />
      <div className="relative">
        <div className="sticky top-0 flex w-full justify-between border-b border-[#E4E4E7] bg-white px-8 py-4">
          <a href="/" target="_blank" rel="noopener noreferrer">
            <img src={MajrLogo} className="absolute w-20" alt="Majr logo" />
          </a>
          <Link
            to={routes.termsOfUse()}
            className="flex w-full justify-center text-xs font-semibold text-[#797373]"
          >
            Terms of Use
          </Link>
        </div>
        <div className="px-4 py-4 sm:px-10 lg:px-20 xl:px-96">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[rehypeRawHtmlParserPlugin]}
            components={{
              p: ({ children }) => (
                <p className="mb-4 font-medium lg:mb-6">{children}</p>
              ),
              a: ({ children, href }) => (
                <a
                  href={href}
                  className="text-blue-600 underline"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {children}
                </a>
              ),
              strong: ({ children }) => (
                <strong className="pb-4 font-extrabold">{children}</strong>
              ),
              ol: ({ children }) => (
                <ol className="ml-4 mt-4 list-decimal px-10">{children}</ol>
              ),
              li: ({ children }) => (
                <li className="mb-3 font-medium lg:mb-6">{children}</li>
              ),

              h1: (props) => <h1 className="font-bold">{props.children}</h1>,
              table: ({ children }) => (
                <div className="overflow-x-auto p-2">
                  <table className="border border-gray-300">{children}</table>
                </div>
              ),
              thead: ({ children }) => (
                <thead className="bg-gray-100">{children}</thead>
              ),
              tbody: ({ children }) => (
                <tbody className="bg-white">{children}</tbody>
              ),
              tr: ({ children }) => (
                <tr className="border-b border-gray-300">{children}</tr>
              ),
              th: ({ children }) => (
                <th className="p-2 font-bold">{children}</th>
              ),
              td: ({ children }) => (
                <td className="border-r p-2">{children}</td>
              ),
            }}
          >
            {termsOfUse}
          </ReactMarkdown>
        </div>
      </div>
    </>
  )
}

export default TermsOfUsePage
