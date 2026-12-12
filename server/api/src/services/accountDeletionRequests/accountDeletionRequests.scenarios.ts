// Two plain members. AccountDeletionRequest carries a bare `userId` uuid with no
// relation, so the only fixture the service needs is somebody to be.
export const standard = defineScenario<{ data: Record<string, unknown> }>({
  user: {
    member: { data: {} },
    other: { data: {} },
  },
})

export type StandardScenario = typeof standard
