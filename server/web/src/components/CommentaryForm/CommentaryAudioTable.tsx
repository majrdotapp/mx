import { useState } from 'react'

import { TrashIcon } from '@heroicons/react/20/solid'

export default function CommentaryAudioTable({
  tracks,
  fields,
  append,
  remove,
  onSubmit,
}) {
  const [newAudio, setNewAudio] = useState('')

  const handleAudioChange = (e) => {
    const id = e.currentTarget.value
    const track = tracks.find((t) => t.id === id)
    const audioId = track.audio?.id
    if (audioId) {
      append({ audioId, title: track.title })
    }
    setNewAudio('')
    onSubmit()
  }

  return (
    <div className="border-b border-gray-900/10 pb-12">
      <h2 className="text-base font-semibold leading-7 text-gray-900">Audio</h2>
      <ul className="flex flex-col space-y-2">
        {fields.map((field, index) => {
          return (
            <li key={field.id} className="flex flex-row align-middle">
              <span
                className="truncated w-full py-1.5 pl-3 pr-10 text-gray-900"
                key={field.id}
              >
                {field.title}
              </span>

              <button
                type="button"
                className=" hover:text-red-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                onClick={() => {
                  remove(index)
                  onSubmit()
                }}
              >
                <TrashIcon className="-ml-0.5 h-5 w-5" aria-hidden="true" />
              </button>
            </li>
          )
        })}
        <div className="flex">
          <select
            className="mt-2 block w-full rounded-md border-0 py-1.5 pl-3 pr-10 text-gray-900 ring-1 ring-inset ring-gray-300 focus:ring-2 focus:ring-indigo-600 sm:text-sm sm:leading-6"
            value={newAudio}
            onChange={handleAudioChange}
          >
            <option value="">Select an audio file</option>
            {tracks
              .filter((t) => !fields.some((f) => f.audioId === t.audio?.id))
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
          </select>
        </div>
      </ul>
    </div>
  )
}
