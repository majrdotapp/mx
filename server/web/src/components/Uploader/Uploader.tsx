import ReactS3Uploader from 'react-s3-uploader'

import { useMutation } from '@redwoodjs/web'

interface UploaderProps {
  children: React.ReactNode
  onFinished: (args: any) => void
}

const CREATE_UPLOADS = gql`
  mutation CreateUpload($input: [UploadInput!]!) {
    createUploads(input: $input) {
      id
      filename
      contentType
      uploadUrl
    }
  }
`

const Uploader = ({ children, onFinished }: UploaderProps) => {
  const [createUploads] = useMutation(CREATE_UPLOADS, {
    refetchQueries: ['GetPostsQuery'],
  })

  const getSignedUrl = async (file, callback) => {
    const fileInput = {
      filename: file.name,
      fileExtension: file.name.split('.').pop(),
      contentType: file.type,
      sourcePath: file.name,
    }

    const result = await createUploads({ variables: { input: [fileInput] } })
    const upload = result?.data?.createUploads?.[0]
    callback({ upload, signedUrl: upload?.uploadUrl })
  }

  const onProgress = (...args) => {
    console.log('onProgress', { args })
  }

  const onError = (...args) => {
    console.log('onError', { args })
  }

  const onFinish = ({ upload }) => {
    onFinished(upload)
  }

  return (
    <label htmlFor="uploader">
      {children}

      <ReactS3Uploader
        className="hidden"
        id="uploader"
        getSignedUrl={getSignedUrl}
        accept="image/*,video/*,audio/*,.aiff"
        multiple={true}
        onProgress={onProgress}
        onError={onError}
        onFinish={onFinish}
      />
    </label>
  )
}

export default Uploader
