import { Switch } from '@headlessui/react'

import { classNames } from 'src/lib/util'

export default function Toggle({ children, value, onChange }) {
  return (
    <Switch.Group
      as="div"
      className="flex flex-grow items-center justify-between"
    >
      <span className="flex flex-grow flex-col">
        <Switch.Label
          as="span"
          className="text-sm font-medium leading-6 text-foreground"
          passive
        >
          {children}
        </Switch.Label>
      </span>
      <Switch
        checked={value}
        onChange={() => {
          if (
            window.confirm(
              'Are you sure you want to toggle this field? Changes will be saved immediately.'
            )
          ) {
            onChange(!value)
          }
        }}
        className={classNames(
          value ? 'bg-primary' : 'bg-muted',
          'relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2'
        )}
      >
        <span
          aria-hidden="true"
          className={classNames(
            value ? 'translate-x-5' : 'translate-x-0',
            'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-background shadow-sm ring-0 transition duration-200 ease-in-out'
          )}
        />
      </Switch>
    </Switch.Group>
  )
}
