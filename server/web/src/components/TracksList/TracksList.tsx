import { classNames } from 'src/lib/util'

// Every TrackType needs a name here. DEMO is in the schema and the SDL but was
// missing from this switch, so a demo track — reachable through the API or
// carried in legacy data, even though the TrackForm picker does not offer it —
// rendered a BLANK Type cell with nothing to identify it.
//
// The default arm exists so the next value added to the enum degrades to the raw
// name rather than disappearing. An unfamiliar label is a prompt to fix it; an
// empty cell reads as data loss.
export const formatTrackType = (type) => {
  switch (type) {
    case 'MASTER':
      return 'Track'
    case 'DEMO':
      return 'Demo'
    case 'VOICE_MEMO':
      return 'Voice Memo'
    case 'COMMENTARY':
      return 'Lyric Commentary'
    default:
      return type ?? ''
  }
}

const TrackListItem = ({ track, selectedTrack, onSelect }) => {
  return (
    <tr
      key={track.id}
      className={classNames(
        'cursor-pointer hover:bg-muted',
        track.id === selectedTrack?.id && 'bg-muted'
      )}
      onClick={() => onSelect(track)}
    >
      <td
        className={classNames(
          'whitespace-nowrap px-3 py-4 text-sm text-muted-foreground',
          track.id === selectedTrack?.id && 'font-medium text-foreground'
        )}
      >
        {track.sortOrder}
      </td>
      <td
        className={classNames(
          'whitespace-nowrap py-4 pl-4 pr-3 text-sm font-medium text-foreground sm:pl-6 lg:pl-8',
          track.id === selectedTrack?.id && 'font-medium text-foreground'
        )}
      >
        {track.title || track.filename || ''}
      </td>
      <td
        className={classNames(
          'whitespace-nowrap px-3 py-4 text-sm text-muted-foreground',
          track.id === selectedTrack?.id && 'font-medium text-foreground'
        )}
      >
        {formatTrackType(track.type)}
      </td>
      <td
        className={classNames(
          'max-w-[200px] truncate text-ellipsis whitespace-nowrap px-3 py-4 text-sm text-muted-foreground',
          track.id === selectedTrack?.id && 'font-medium text-foreground'
        )}
      >
        {track.caption}
      </td>
      <td
        className={classNames(
          'whitespace-nowrap px-3 py-4 text-sm text-muted-foreground',
          track.id === selectedTrack?.id && 'font-medium text-foreground'
        )}
      >
        {track.tier}
      </td>
      <td
        className={classNames(
          'whitespace-nowrap px-3 py-4 text-sm text-muted-foreground',
          track.id === selectedTrack?.id && 'font-medium text-foreground'
        )}
      >
        {track.price ?? '0.00'}
      </td>
    </tr>
  )
}

export default function TracksList({ tracks, selectedTrack, onSelect }) {
  return (
    <div className="rounded-b-md px-4 sm:px-6 lg:px-8">
      <div className="flow-root">
        <div className="-mx-4 -my-2 overflow-x-auto sm:-mx-6 lg:-mx-8">
          <div className="inline-block min-w-full py-2 align-middle">
            <table className="min-w-full divide-y divide-border">
              <thead>
                <tr>
                  <th></th>
                  <th
                    scope="col"
                    className="py-3.5 pl-4 pr-3 text-left font-mono text-[11px] uppercase tracking-wider text-muted-foreground sm:pl-6 lg:pl-8"
                  >
                    File Title
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3.5 text-left font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
                  >
                    Type
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3.5 text-left font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
                  >
                    Caption
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3.5 text-left font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
                  >
                    Paid
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3.5 text-left font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
                  >
                    Price
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {tracks.map((track) => (
                  <TrackListItem
                    key={track.id}
                    track={track}
                    onSelect={onSelect}
                    selectedTrack={selectedTrack}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
