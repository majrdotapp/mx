/**
 * Mirrors package.json; bumped alongside it — and alongside registry/media-encoding/server.json,
 * the MCP Registry listing, whose immutable version must match the card this service serves.
 * 1.2.0 = managed storage (POST /v1/uploads + structured managed outputs; optional
 * destination/callback). 1.3.0 = the MCP surface (POST /mcp: create_upload / encode_media /
 * get_encoding_job over the SAME operations). 1.3.1 = self-serve keys.
 * 1.3.2 = the free-tier meter's 429 in llms.txt and the OpenAPI contract.
 *
 * Its own module so the service card (discovery.ts) and the OpenAPI document (openapi.ts) read
 * the same value without importing each other.
 */
export const SERVICE_VERSION = '1.3.2'
