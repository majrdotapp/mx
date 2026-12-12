import type { QueryResolvers } from 'types/graphql'

// TOMBSTONE — see api/src/graphql/supportedClients.sdl.ts for why
// this field still exists after the table was dropped.
//
// Always empty, deliberately. Pre-identity builds treat "my version is not in
// the supported list" as update-required, so an empty list routes every one of
// them to their existing update screen. It takes no arguments and touches no
// table: there is nothing left to look up.
export const supportedClients: QueryResolvers['supportedClients'] = async () =>
  []
