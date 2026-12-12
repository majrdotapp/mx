import { render, screen, fireEvent } from '@redwoodjs/testing/web'

import Toggle from './Toggle'

// This switch saves immediately — there is no form to submit and no undo — so the
// confirm() is the only thing between a stray tap and a persisted change. These
// tests exist to keep that prompt in place.

describe('Toggle', () => {
  const confirmSpy = jest.spyOn(window, 'confirm')

  afterEach(() => confirmSpy.mockReset())
  afterAll(() => confirmSpy.mockRestore())

  it('labels the switch with its children', () => {
    confirmSpy.mockReturnValue(false)
    render(
      <Toggle value={false} onChange={jest.fn()}>
        Sell
      </Toggle>
    )

    expect(screen.getByText('Sell')).toBeInTheDocument()
  })

  it('reflects the current value to assistive tech', () => {
    confirmSpy.mockReturnValue(false)
    const { rerender } = render(
      <Toggle value={false} onChange={jest.fn()}>
        Sell
      </Toggle>
    )
    expect(screen.getByRole('switch')).not.toBeChecked()

    rerender(
      <Toggle value={true} onChange={jest.fn()}>
        Sell
      </Toggle>
    )
    expect(screen.getByRole('switch')).toBeChecked()
  })

  it('asks before saving, and saves the flipped value when confirmed', () => {
    confirmSpy.mockReturnValue(true)
    const onChange = jest.fn()

    render(
      <Toggle value={false} onChange={onChange}>
        Sell
      </Toggle>
    )
    fireEvent.click(screen.getByRole('switch'))

    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('does NOT save when the prompt is dismissed', () => {
    // The whole point of the prompt. Losing this means a stray tap writes.
    confirmSpy.mockReturnValue(false)
    const onChange = jest.fn()

    render(
      <Toggle value={false} onChange={onChange}>
        Sell
      </Toggle>
    )
    fireEvent.click(screen.getByRole('switch'))

    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('warns that the change is saved immediately', () => {
    confirmSpy.mockReturnValue(false)

    render(
      <Toggle value={true} onChange={jest.fn()}>
        Sell
      </Toggle>
    )
    fireEvent.click(screen.getByRole('switch'))

    expect(confirmSpy).toHaveBeenCalledWith(
      expect.stringMatching(/saved immediately/i)
    )
  })
})
