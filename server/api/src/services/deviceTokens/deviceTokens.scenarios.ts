import type { Prisma } from '@prisma/client'

// defineScenario constrains its type parameter to `{ data: any }` and runs it
// through ts-toolbelt's Compute, which overflows on a union of Prisma CreateArgs.
// The parameter stays structural; the per-model return annotations type-check the
// seeded columns.
type ScenarioArgs = { data: Record<string, unknown> }

// `member` carries a fan profile, because the Knock subscription copies its
// contact details onto the recipient. `plain` has none, which is the case that
// proves the service still subscribes a member who never filled one in.
export const standard = defineScenario<ScenarioArgs>({
  user: {
    member: { data: {} },
    plain: { data: {} },
  },
  fanProfile: {
    member: (scenario): Prisma.FanProfileCreateArgs => ({
      data: {
        email: 'member@example.com',
        phone: '+15555550100',
        location: 'Nashville, TN',
        user: { connect: { id: scenario.user.member.id } },
      },
    }),
  },
})

export type StandardScenario = typeof standard
