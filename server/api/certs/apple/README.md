# Apple root certificates

Trust anchors for verifying StoreKit 2 signed transactions (JWS). `@apple/app-store-server-library`
does not bundle these — its README says to download them from
[Apple PKI](https://www.apple.com/certificateauthority/) and hand them to `SignedDataVerifier`
yourself. `api/src/lib/appStore.ts` reads every `.cer`/`.der`/`.pem`/`.crt` in the directory named by
`APPLE_ROOT_CERTS_DIR`.

**Without these the song rail is closed.** `getVerifier()` returns null when the cert list is empty,
`verifyAppStoreTransaction` refuses to grant, and `completeTransaction` throws `Invalid Transaction` —
after Apple has already charged the buyer.

## What is here

Downloaded from Apple PKI on 2026-08-29. Each is self-signed (subject == issuer), which is what makes
it a root:

| File | Subject | Expires | SHA-256 |
| --- | --- | --- | --- |
| `AppleIncRootCertificate.cer` | Apple Root CA | 2035-02-09 | `B0:B1:73:0E:CB:C7:FF:45:05:14:2C:49:F1:29:5E:6E:DA:6B:CA:ED:7E:2C:68:C5:BE:91:B5:A1:10:01:F0:24` |
| `AppleRootCA-G2.cer` | Apple Root CA - G2 | 2039-04-30 | `C2:B9:B0:42:DD:57:83:0E:7D:11:7D:AC:55:AC:8A:E1:94:07:D3:8E:41:D8:8F:32:15:BC:3A:89:04:44:A0:50` |
| `AppleRootCA-G3.cer` | Apple Root CA - G3 | 2039-04-30 | `63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79` |

G3 is the one StoreKit 2 JWS chains to today. G2 and the original root are included because Apple
publishes them as current roots and the library takes an array — a chain that moves to a different
root keeps verifying instead of failing closed on a day nobody is watching.

## Verify before trusting

These are trust anchors for payment verification. Do not take the table above on faith — check each
file against Apple's published fingerprints:

```sh
for f in api/certs/apple/*.cer; do
  echo "$f"
  openssl x509 -inform DER -in "$f" -noout -subject -issuer -enddate -fingerprint -sha256
done
```

Subject must equal issuer (self-signed root), and the SHA-256 must match what Apple lists on the PKI
page.

## Updating

Roots change rarely, and an expiry is a hard cutoff for song purchases — not a degradation. Re-download
from Apple PKI, verify fingerprints, replace the files, and redeploy. Adding a new root is safe;
removing one is not, unless nothing in the wild still chains to it.
