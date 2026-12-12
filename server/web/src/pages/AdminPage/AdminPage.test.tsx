import { render, screen, fireEvent } from '@redwoodjs/testing/web'

import AdminPage from './AdminPage'

describe('AdminPage', () => {
  beforeEach(() => {
    mockCurrentUser({ id: 'admin1', roles: 'ADMIN' })
    mockGraphQLQuery('AdminAccountsQuery', () => ({
      artists: [
        { id: 'art1', name: 'Blue', slug: 'blue' },
        { id: 'art2', name: 'Red Room', slug: 'red-room' },
      ],
      users: [
        { id: 'admin1', phone: '+15550000001', roles: 'ADMIN' },
        { id: 'fan1', phone: '+15551234567', roles: 'FAN' },
      ],
    }))
  })

  it('lists artists and accounts', async () => {
    render(<AdminPage />)

    expect(await screen.findByText('Blue')).toBeInTheDocument()
    expect(screen.getByText('Red Room')).toBeInTheDocument()
    expect(screen.getByText('+15551234567')).toBeInTheDocument()
  })

  it('filters artists by name and accounts by phone digits', async () => {
    render(<AdminPage />)
    await screen.findByText('Blue')

    const search = screen.getByRole('searchbox')

    fireEvent.change(search, { target: { value: 'red' } })
    expect(screen.queryByText('Blue')).not.toBeInTheDocument()
    expect(screen.getByText('Red Room')).toBeInTheDocument()

    fireEvent.change(search, { target: { value: '(555) 123' } })
    expect(screen.getByText('+15551234567')).toBeInTheDocument()
    expect(screen.queryByText('+15550000001')).not.toBeInTheDocument()
  })

  it('offers no delete button on your own account', async () => {
    render(<AdminPage />)
    await screen.findByText('Blue')

    // Two artists + one other account. The admin's own row has none.
    expect(screen.getAllByRole('button', { name: /delete/i })).toHaveLength(2)
    // getByRole throws on more than one match, so this asserts exactly one.
    expect(screen.getByRole('button', { name: /remove/i })).toBeInTheDocument()
  })
})
