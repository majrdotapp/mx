import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'

dayjs.extend(utc)

import DeleteUploadButton from 'src/components/DeleteUploadButton'

interface UploadFormProps {
  upload: any
  onClose: () => void
}

function UploadForm({ upload, onClose }: UploadFormProps) {
  return (
    <div className="mt-10">
      <div className="px-4 sm:px-0">
        <h3 className="text-base font-semibold leading-7 text-foreground">
          {upload.filename}
        </h3>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
          Pending upload
        </p>
      </div>
      <div className="mt-6 border-t border-border">
        <dl className="divide-y divide-border">
          <div className="px-4 py-6  sm:gap-4 sm:px-0">
            <dt className="text-sm font-medium leading-6 text-foreground">
              File name
            </dt>
            <dd className="mt-1 text-sm leading-6 text-muted-foreground sm:col-span-2 sm:mt-0">
              {upload.filename}
            </dd>
          </div>
          <div className="px-4 py-6  sm:gap-4 sm:px-0">
            <dt className="text-sm font-medium leading-6 text-foreground">
              Status
            </dt>
            <dd className="mt-1 text-sm leading-6 text-muted-foreground sm:col-span-2 sm:mt-0">
              {upload.status}
            </dd>
          </div>
          {upload.error ? (
            <div className="px-4 py-6  sm:gap-4 sm:px-0">
              <dt className="text-sm font-medium leading-6 text-foreground">
                Error
              </dt>
              <dd className="mt-1 font-mono text-xs leading-6 text-destructive sm:col-span-2 sm:mt-0">
                {upload.error}
              </dd>
            </div>
          ) : null}
          <div className="px-4 py-6  sm:gap-4 sm:px-0">
            <DeleteUploadButton upload={upload} onDelete={onClose} />
          </div>
        </dl>
      </div>
    </div>
  )
}

export default UploadForm
