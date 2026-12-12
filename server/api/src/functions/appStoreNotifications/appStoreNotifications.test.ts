import {
  reportAppStoreConfigGap,
  verifyAppStoreNotification,
} from 'src/lib/appStore'
import { reconcileRefund } from 'src/services/transactions/transactions'

import { handler } from './appStoreNotifications'

// This endpoint's own job is narrow: reject what Apple did not sign, route the
// types that end a sale, and ignore the rest without wedging Apple's retries.
// Signature verification is the app-store library's, and reconcileRefund is
// covered against a real database in transactions.test.ts — both are mocked so
// these tests are about the routing.
// The mock has to export what the handler actually imports. It exported
// describeAppStoreConfigGap while the handler had moved on to
// reportAppStoreConfigGap, so the unconfigured case called `undefined`, threw a
// TypeError, and the handler's catch-all turned that into the very 500 the test
// asserts — passing without ever reaching the branch it was written for.
jest.mock('src/lib/appStore', () => ({
  verifyAppStoreNotification: jest.fn(),
  reportAppStoreConfigGap: jest.fn(),
}))
jest.mock('src/services/transactions/transactions', () => ({
  reconcileRefund: jest.fn(),
}))
jest.mock('src/lib/logger', () => ({
  logger: {
    child: () => ({ warn: jest.fn(), error: jest.fn(), info: jest.fn() }),
  },
}))

const mockVerify = verifyAppStoreNotification as jest.Mock
const mockReport = reportAppStoreConfigGap as jest.Mock
const mockReconcile = reconcileRefund as jest.Mock

const event = (payload: unknown) => ({ body: JSON.stringify(payload) } as never)

const TRANSACTION_ID = '3f0f1c1e-6f1f-4f6a-9d3f-1a2b3c4d5e6f'

// sentryWrapper's exported type takes the event alone, but the Lambda wrapper
// underneath writes to the context object at runtime, so it has to be passed —
// and cannot be null. Call through an alias that accepts both.
const invoke = handler as unknown as (
  event: unknown,
  context: unknown
) => Promise<{ statusCode: number }>
const lambdaContext = {}

describe('appStoreNotifications', () => {
  beforeEach(() => {
    mockVerify.mockReset()
    mockReconcile.mockReset()
    mockReport.mockReset()
  })

  it('rejects a payload Apple did not sign', async () => {
    // Unverifiable is unauthenticated. 401, not 500 — retrying the same unsigned
    // body will never verify, and a 500 would have Apple redeliver it for days.
    mockVerify.mockResolvedValue({ status: 'unverifiable' })

    const response = await invoke(
      event({ signedPayload: 'nope' }),
      lambdaContext
    )

    expect(response.statusCode).toEqual(401)
    expect(mockReconcile).not.toHaveBeenCalled()
  })

  it('asks Apple to retry when our own verifier is not configured', async () => {
    // The defect this test exists for: a missing env var used to leave by the
    // same 401 door as a forged payload. Apple would spend its five retries and
    // drop the refund, and nothing in the logs would have said why. It is our
    // fault and it is fixable, so it has to look like a server error.
    mockVerify.mockResolvedValue({ status: 'unconfigured' })

    const response = await invoke(
      event({ signedPayload: 'ey...' }),
      lambdaContext
    )

    expect(response.statusCode).toEqual(500)
    // Assert the branch actually ran. Without this the test cannot tell a
    // deliberate 500 from an exception the catch-all swallowed into one.
    expect(mockReport).toHaveBeenCalledTimes(1)
    expect(mockReconcile).not.toHaveBeenCalled()
  })

  it('rejects a body that is not JSON without asking Apple to retry it', async () => {
    // Used to leave by the catch-all 500, which spends all five retries over
    // three days on bytes that will never parse.
    const response = await invoke({ body: 'not json at all' }, lambdaContext)

    expect(response.statusCode).toEqual(401)
    expect(mockVerify).not.toHaveBeenCalled()
    expect(mockReconcile).not.toHaveBeenCalled()
  })

  it('acks a refund whose appAccountToken is not a uuid', async () => {
    // transaction.id is a Postgres uuid: handing Prisma a malformed one throws
    // rather than missing, and that throw used to become a 500. A token we
    // cannot use is not a reason for Apple to come back.
    mockVerify.mockResolvedValue({
      status: 'verified',
      notification: {
        notificationType: 'REFUND',
        notificationUUID: 'n5',
        appAccountToken: 'not-a-uuid',
      },
    })

    const response = await invoke(
      event({ signedPayload: 'ey...' }),
      lambdaContext
    )

    expect(response.statusCode).toEqual(200)
    expect(mockReconcile).not.toHaveBeenCalled()
  })

  it.each(['REFUND', 'REVOKE'])(
    'ends the sale on %s',
    async (notificationType) => {
      mockVerify.mockResolvedValue({
        status: 'verified',
        notification: {
          notificationType,
          notificationUUID: 'n1',
          // Apple echoes the token uppercase; the id is ours either way.
          appAccountToken: TRANSACTION_ID.toUpperCase(),
        },
      })

      const response = await invoke(
        event({ signedPayload: 'ey...' }),
        lambdaContext
      )

      expect(response.statusCode).toEqual(200)
      expect(mockReconcile).toHaveBeenCalledWith({
        transactionId: TRANSACTION_ID.toUpperCase(),
        source: `appstore.${notificationType}`,
      })
    }
  )

  it('acks a refund it cannot tie to a transaction', async () => {
    // No appAccountToken means the purchase did not come through our flow.
    // Nothing to reconcile, and nothing Apple should keep retrying either.
    mockVerify.mockResolvedValue({
      status: 'verified',
      notification: { notificationType: 'REFUND', notificationUUID: 'n2' },
    })

    const response = await invoke(
      event({ signedPayload: 'ey...' }),
      lambdaContext
    )

    expect(response.statusCode).toEqual(200)
    expect(mockReconcile).not.toHaveBeenCalled()
  })

  it('acks the notification types this app does not sell', async () => {
    mockVerify.mockResolvedValue({
      status: 'verified',
      notification: { notificationType: 'DID_RENEW', notificationUUID: 'n3' },
    })

    const response = await invoke(
      event({ signedPayload: 'ey...' }),
      lambdaContext
    )

    expect(response.statusCode).toEqual(200)
    expect(mockReconcile).not.toHaveBeenCalled()
  })

  it('asks Apple to retry when reconciliation fails', async () => {
    // A refund we failed to apply is a buyer keeping content they were refunded
    // for. 500 so Apple delivers it again.
    mockVerify.mockResolvedValue({
      status: 'verified',
      notification: {
        notificationType: 'REFUND',
        notificationUUID: 'n4',
        appAccountToken: TRANSACTION_ID,
      },
    })
    mockReconcile.mockRejectedValue(new Error('database is down'))

    const response = await invoke(
      event({ signedPayload: 'ey...' }),
      lambdaContext
    )

    expect(response.statusCode).toEqual(500)
  })
})
