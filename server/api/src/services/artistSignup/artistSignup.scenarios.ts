import type { User } from '@prisma/client'

import type { ScenarioData } from '@redwoodjs/testing/api'

export const standard = defineScenario({
  user: {
    fan: {
      data: {
        id: '55555555-5555-4555-8555-555555555555',
        phone: '+14155550170',
        roles: 'FAN',
      },
    },
    admin: {
      data: {
        id: '66666666-6666-4666-8666-666666666666',
        phone: '+14155550171',
        roles: 'ADMIN',
      },
    },
    phoneless: {
      data: {
        id: '77777777-7777-4777-8777-777777777777',
        roles: 'FAN',
      },
    },
  },
})

export type StandardScenario = ScenarioData<User, 'user'>
