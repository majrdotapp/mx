import { S3Client } from '@aws-sdk/client-s3'
import * as S3RequestPresigner from '@aws-sdk/s3-request-presigner'
import { formatUrl } from '@aws-sdk/util-format-url'
import { Hash } from '@smithy/hash-node'
import { HttpRequest } from '@smithy/protocol-http'
import { NodeJsClient } from '@smithy/types'
import { parseUrl } from '@smithy/url-parser'

const credentials = {
  accessKeyId: process.env.MINIO_USER,
  secretAccessKey: process.env.MINIO_PASSWORD,
}

export const minioClient = new S3Client({
  credentials,
  endpoint: process.env.MINIO_PRIVATE_ENDPOINT,
  region: process.env.S3_REGION,
  forcePathStyle: true,
}) as NodeJsClient<S3Client>

export const createPresignedUrl = async ({
  bucket,
  key,
}: {
  bucket: string
  key: string
}) => {
  const url = parseUrl(`${process.env.MINIO_PUBLIC_HOST}/${bucket}/${key}`)

  const presigner = new S3RequestPresigner.S3RequestPresigner({
    credentials,
    region: process.env.S3_REGION,
    sha256: Hash.bind(null, 'sha256'),
  })

  const signedUrlObject = await presigner.presign(
    new HttpRequest({
      ...url,
      method: 'PUT',
    })
  )

  return formatUrl(signedUrlObject)
}
