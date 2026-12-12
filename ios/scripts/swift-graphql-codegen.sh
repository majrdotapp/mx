#!/usr/bin/env zsh

# Regenerates the SwiftGraphQL bindings. This is the ONLY way API.swift is
# produced — never edit it by hand.
#
#   sh scripts/swift-graphql-codegen.sh                 # against a local API
#   sh scripts/swift-graphql-codegen.sh schema.json     # against a schema file
#
# The file form takes a GraphQL introspection result (the JSON an introspection
# query returns), not SDL — useful when the API can't be run locally.
#
# There is exactly one generated copy, in the GraphQLClient module. Every target
# that talks GraphQL compiles against that module. (A second, target-less copy
# used to sit in Shared/GraphQL/API.swift — this script wrote to it, nothing
# built it, so regenerating silently changed nothing. It's gone.)

SCHEMA=${1:-http://localhost:3001/graphql}
OUTPUT=Packages/mx/Sources/GraphQLClient/GraphQL/API.swift
# swift-graphql resolves -o relative to the CWD, so the scratch file has to live
# in the repo. The leading dot keeps SwiftPM from treating it as a source file.
TMP=Packages/mx/Sources/GraphQLClient/GraphQL/.API.swift.tmp

if ! swift-graphql "$SCHEMA" --config swiftgraphql.yml -o "$TMP"; then
  echo "swift-graphql: failed to generate from $SCHEMA. Keeping $OUTPUT."
  rm -f "$TMP"
  exit 0
fi

# Run this by hand after a schema change, then build. Builds do not run it:
# swift-graphql versions order arguments differently, so a build on a machine
# with another version would rewrite API.swift and break every caller.
# Only replace the file when the output changed.
if cmp -s "$TMP" "$OUTPUT"; then
  rm -f "$TMP"
  echo "swift-graphql: $OUTPUT is up to date."
  exit 0
fi

mv "$TMP" "$OUTPUT"
echo "swift-graphql: regenerated $OUTPUT."
