import { classNames } from 'src/lib/util'

const PendingListItem = ({ upload, selectedUpload, onSelect }) => {
  return (
    <>
      <li
        key={upload.id}
        className={classNames(
          upload.id === selectedUpload?.id
            ? 'border-primary'
            : 'border-transparent',
          'relative rounded-md border-2 p-1'
        )}
      >
        <button
          onClick={() => onSelect(upload)}
          type="button"
          className="group block overflow-hidden rounded-md bg-muted"
        >
          <div className="pointer-events-none block aspect-square h-full w-full rounded-md object-cover group-hover:opacity-75">
            <div className="col flex h-full w-full bg-muted">
              {upload.status !== 'FAILED' ? (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.5}
                  stroke="currentColor"
                  className="m-auto h-1/2 min-h-[120px] w-1/2 min-w-[120px] text-muted-foreground"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
                  />
                </svg>
              ) : (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.5}
                  stroke="currentColor"
                  className="m-auto h-1/2 min-h-[120px] w-1/2 min-w-[120px] text-muted-foreground"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"
                  />
                </svg>
              )}
            </div>
          </div>
        </button>
      </li>
    </>
  )
}

export default PendingListItem
