import type { User } from '@prisma/client'

import type { ScenarioData } from '@redwoodjs/testing/api'

export const standard = defineScenario({
  user: {
    fan: {
      data: {
        id: '11111111-1111-4111-8111-111111111111',
        phone: '+14155550150',
        roles: 'FAN',
      },
    },
    admin: {
      data: {
        id: '22222222-2222-4222-8222-222222222222',
        phone: '+14155550151',
        roles: 'ADMIN',
      },
    },
    softDeleted: {
      data: {
        id: '33333333-3333-4333-8333-333333333333',
        phone: '+14155550152',
        roles: 'FAN',
        deletedAt: new Date('2026-01-01T00:00:00Z'),
      },
    },
    conflictOwner: {
      data: {
        id: '44444444-4444-4444-8444-444444444444',
        phone: '+14155550160',
        roles: 'FAN',
      },
    },
  },
})

export type StandardScenario = ScenarioData<User, 'user'>
