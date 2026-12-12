import { Asset } from 'api/src/project';
import { useEffect } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import type { CommentaryType } from './extensions/commentary';

type FormData = {
  text: string;
  media?: { path: string }[];
};

interface LyricCommentaryProps {
  canDelete: boolean;
  onDelete?: () => void;
  onClose?: () => void;
  onSubmit?: (data: FormData) => void;
  initialValue?: FormData;
  initialEditing?: boolean;
  media: Asset[];
}

const LyricCommentary = ({
  onSubmit = (data) => data,
  canDelete,
  onDelete = () => {},
  onClose = () => {},
  initialValue,
  media,
}: LyricCommentaryProps) => {
  const { control, handleSubmit, reset, register } = useForm<FormData>({
    defaultValues: {
      text: '',
      media: initialValue?.media || [{ path: '' }],
    },
  });

  const { fields, append, prepend, remove, swap, move, insert } = useFieldArray(
    {
      control,
      name: 'media',
    },
  );

  const _onSubmit = (data: FormData) => {
    const media = data.media?.filter((m) => !!m.path);
    if (!data?.text.length && !media.length) {
      onDelete();
    } else {
      onSubmit({ ...data, media });
    }
    onClose();
  };

  const handleDelete = (e) => {
    e.preventDefault();
    onDelete();
  };

  useEffect(() => {
    reset(initialValue);
  }, [initialValue]);

  return (
    <form
      onSubmit={handleSubmit(_onSubmit)}
      className="flex flex-col space-y-2 border-[1px] p-2 bg-white rounded shadow-md"
    >
      <h1 className="font-bold">Add Commentary</h1>
      <Controller
        name="text"
        control={control}
        render={({ field }) => (
          <textarea placeholder="Add lyrical commentary" rows={5} {...field} />
        )}
      />
      <label>Media</label>
      <ul className="flex flex-col space-y-2">
        {fields.map((item, index) => {
          return (
            <li key={item.id} className="flex flex-row">
              <Controller
                name={`media.${index}.path`}
                control={control}
                render={({ field }) => (
                  <select {...field}>
                    <option value="">None</option>
                    {media.map((a) => (
                      <option key={a.path} value={a.path}>
                        {a.filename}
                      </option>
                    ))}
                  </select>
                )}
              />
              <button
                type="button"
                onClick={() => remove(index)}
                className="inline-flex items-center rounded border border-transparent bg-red-600 px-1 ml-2 text-xs font-medium text-white shadow-sm hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
              >
                -
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={() => {
          append({ path: '' });
        }}
        className="self-start inline-flex items-center rounded border border-transparent bg-green-600 px-1 text-xs font-medium text-white shadow-sm hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
      >
        +
      </button>

      <div className="flex flex-row space-x-4 justify-end pt-2">
        {canDelete && (
          <button
            onClick={handleDelete}
            className="inline-flex items-center rounded border border-transparent bg-red-600 px-2 py-1 text-xs font-medium text-white shadow-sm hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2"
          >
            Remove
          </button>
        )}
        <button
          type="submit"
          onClick={handleSubmit(_onSubmit)}
          className="inline-flex items-center rounded border border-transparent bg-indigo-600 px-2 py-1 text-xs font-medium text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
        >
          Save
        </button>
      </div>
    </form>
  );
};

export default LyricCommentary;
