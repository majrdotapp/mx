// The Resend seam, mocked: these assert on WHAT the job sends, which is the whole of what
// changed when ActiveCampaign was replaced. The write's own request shapes and failure
// behaviour are covered in api/src/lib/resendContact.test.ts.
jest.mock('src/lib/resendContact', () => ({
  syncArtistContactToResend: jest.fn(async () => 'created'),
}))

const mockFindUnique = jest.fn()
jest.mock('src/lib/db', () => ({
  db: { contact: { findUnique: (...args: unknown[]) => mockFindUnique(...args) } },
}))

import { syncArtistContactToResend } from 'src/lib/resendContact'

import { syncArtistContact } from './contacts'

const contact = {
  id: 'contact-1',
  email: 'artist@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  city: 'London',
  phone: '+15555550123',
  type: 'ARTIST',
  birthday: null,
}

describe('syncArtistContact', () => {
  beforeEach(() => {
    mockFindUnique.mockReset()
    ;(syncArtistContactToResend as jest.Mock).mockClear()
  })

  it('sends the email and the signup name, and nothing else', async () => {
    mockFindUnique.mockResolvedValue(contact)

    await syncArtistContact({ contactId: 'contact-1' })

    expect(syncArtistContactToResend).toHaveBeenCalledTimes(1)
    // ActiveCampaign carried six custom fields — city, birthday, type, invitedByArtist,
    // artistName, deepLink — and none is carried over. A wide spread would LOOK like it worked:
    // Resend accepts the write and silently drops every property it has no definition for. So
    // the absence of those columns here is the feature, not an oversight.
    expect(syncArtistContactToResend).toHaveBeenCalledWith('artist@example.com', {
      first_name: 'Ada',
      last_name: 'Lovelace',
    })

    // No subscription argument exists to pass. The account-global `unsubscribed` flag is shared
    // by every sender on the Resend account — setting it would silence their broadcasts, and
    // clearing it would resubscribe the person to all of them — so the write module has no
    // parameter for it at all. That is a stronger guarantee than a flag saying not to.
    const [, extras] = (syncArtistContactToResend as jest.Mock).mock.calls[0]
    expect(Object.keys(extras).sort()).toEqual(['first_name', 'last_name'])
  })

  it.each([
    ['the contact was rolled back', null],
    ['the contact has no email', { ...contact, email: null }],
  ])('does nothing when %s', async (_label, row) => {
    mockFindUnique.mockResolvedValue(row)

    await syncArtistContact({ contactId: 'contact-1' })

    expect(syncArtistContactToResend).not.toHaveBeenCalled()
  })

  it('ignores the artistName and deepLink the queue still carries', async () => {
    // The enqueue site and the ThirdPartyJob type are unchanged, so jobs sitting in Redis from
    // before the swap still arrive with these. They must not reach the contract.
    mockFindUnique.mockResolvedValue(contact)

    await syncArtistContact({
      contactId: 'contact-1',
      artistName: 'Ada L',
      deepLink: 'https://example.com/ada',
    })

    const [email, extras] = (syncArtistContactToResend as jest.Mock).mock.calls[0]
    expect(email).toEqual('artist@example.com')
    expect(extras).not.toHaveProperty('artistName')
    expect(extras).not.toHaveProperty('deepLink')
  })
})
