import { render } from '@redwoodjs/testing/web'

import TermsOfUsePage from './TermsOfUsePage'

//   Improve this test with help from the Redwood Testing Doc:
//   https://redwoodjs.com/docs/testing#testing-pages-layouts

describe('TermsOfUsePage', () => {
  it('renders successfully', () => {
    expect(() => {
      render(<TermsOfUsePage />)
    }).not.toThrow()
  })
})
