import type { Prisma, ClientVersionRule } from '@prisma/client'

import type { ScenarioData } from '@redwoodjs/testing/api'

export const standard = defineScenario<Prisma.ClientVersionRuleCreateArgs>({
  clientVersionRule: {
    blockedVersion: {
      data: { platform: 'ios', kind: 'BLOCKED_VERSION', version: '2.0.1' },
    },
    blockedRange: {
      data: {
        platform: 'ios',
        kind: 'BLOCKED_RANGE',
        minVersion: '1.5.0',
        maxVersion: '1.6.9',
      },
    },
    retired: {
      data: {
        platform: 'ios',
        kind: 'BLOCKED_VERSION',
        version: '3.0.0',
        deletedAt: new Date('2026-01-01T00:00:00Z'),
      },
    },
    otherPlatform: {
      data: { platform: 'web', kind: 'BLOCKED_VERSION', version: '9.9.9' },
    },
  },
})

export const minimum = defineScenario<Prisma.ClientVersionRuleCreateArgs>({
  clientVersionRule: {
    ios: { data: { platform: 'ios', kind: 'MINIMUM', version: '2.0.0' } },
  },
})

export const inactiveOnly = defineScenario<Prisma.ClientVersionRuleCreateArgs>({
  clientVersionRule: {
    retired: {
      data: {
        platform: 'ios',
        kind: 'BLOCKED_VERSION',
        version: '1.0.0',
        deletedAt: new Date('2026-01-01T00:00:00Z'),
      },
    },
  },
})

export type StandardScenario = ScenarioData<
  ClientVersionRule,
  'clientVersionRule'
>
