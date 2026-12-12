// `deleted` is already soft-deleted, which is what proves the reads filter on
// deletedAt rather than assuming every row is live.
export const standard = defineScenario<{ data: Record<string, unknown> }>({
  user: {
    member: { data: {} },
    other: { data: {} },
    admin: { data: { roles: 'ADMIN' } },
    deleted: { data: { deletedAt: new Date('2023-07-01T00:00:00.000Z') } },
  },
})

export type StandardScenario = typeof standard
