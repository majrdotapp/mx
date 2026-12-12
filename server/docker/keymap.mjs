// Local stand-in for the key service that the media encoder reads (KEY_MAP_URL).
// The encoder accepts an API key only if this map lists the SHA-256 of the key.
// This map lists one key: the MX API's encoder token. Local use only.
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'

const keyMapToken = process.env.KEY_MAP_TOKEN
const serverToken = process.env.MEDIA_ENCODING_SERVICE_TOKEN
if (!keyMapToken || !serverToken) {
  console.error('keymap: set KEY_MAP_TOKEN and MEDIA_ENCODING_SERVICE_TOKEN (run yarn setup)')
  process.exit(1)
}

// The product must be 'majr': the MX API sends caller 'majr' (api/src/lib/mediaEncoding.ts).
const hash = createHash('sha256').update(serverToken).digest('hex')
const body = JSON.stringify({ keys: { [hash]: { account: 'local', product: 'majr' } } })

createServer((req, res) => {
  if (req.url !== '/v1/keys/map') return res.writeHead(404).end()
  if (req.headers.authorization !== `Bearer ${keyMapToken}`) return res.writeHead(401).end()
  res.writeHead(200, { 'content-type': 'application/json' }).end(body)
}).listen(8790, () => console.log('keymap: listening on 8790'))
