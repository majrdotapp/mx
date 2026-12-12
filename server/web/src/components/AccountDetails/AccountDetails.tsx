import { useEffect } from 'react'

import { useForm, SubmitHandler } from 'react-hook-form'

import { useMutation } from '@redwoodjs/web'

import { Button } from 'src/ui/button'
import { Field } from 'src/ui/field'
import { Input } from 'src/ui/input'

import { Contact } from '../../../types/graphql'

import countries from './countries'

interface AccountDetailsProps {
  contact: Contact
}

type AccountFormData = {
  firstName: string
  lastName: string
  street: string
  street2: string
  city: string
  state: string
  zip: string
  country: string
  company: string
  title: string
}

const UPDATE_CONTACT = gql`
  mutation UpdateContact($id: UUID!, $input: ContactInput!) {
    updateContact(id: $id, input: $input) {
      id
      firstName
      lastName
      company
      title
      email
      phone
      country
      street
      street2
      city
      state
      zip
    }
  }
`

const selectClass =
  'flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'

const AccountDetails = ({ contact }: AccountDetailsProps) => {
  const [updateContact] = useMutation(UPDATE_CONTACT)

  const {
    register,
    reset,
    handleSubmit,
    formState: { isDirty },
  } = useForm<AccountFormData>({
    shouldFocusError: false,
    defaultValues: {
      ...contact,
      id: undefined,
      __typename: undefined,
    },
  })

  useEffect(() => {
    if (!contact) {
      return reset({
        firstName: null,
        lastName: null,
        street: null,
        street2: null,
        city: null,
        state: null,
        zip: null,
        country: null,
        company: null,
        title: null,
      })
    }
    reset({
      ...contact,
      id: undefined,
      __typename: undefined,
    })
  }, [contact, reset])

  const onSubmit: SubmitHandler<AccountFormData> = async (
    data: AccountFormData
  ) => {
    if (!isDirty) return
    await updateContact({ variables: { id: contact.id, input: data } })
  }

  return (
    <form
      className="max-w-2xl border border-border bg-card p-6"
      onSubmit={handleSubmit(onSubmit)}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="First name" htmlFor="firstName">
          <Input
            {...register('firstName')}
            id="firstName"
            type="text"
            autoComplete="given-name"
          />
        </Field>

        <Field label="Last name" htmlFor="lastName">
          <Input
            {...register('lastName')}
            id="lastName"
            type="text"
            autoComplete="family-name"
          />
        </Field>

        <Field
          label="Address line 1"
          htmlFor="street"
          className="sm:col-span-2"
        >
          <Input
            {...register('street')}
            id="street"
            type="text"
            autoComplete="address-line1"
          />
        </Field>

        <Field
          label="Address line 2"
          htmlFor="street2"
          className="sm:col-span-2"
        >
          <Input
            {...register('street2')}
            id="street2"
            type="text"
            autoComplete="address-line2"
          />
        </Field>

        <Field label="City" htmlFor="city">
          <Input
            {...register('city')}
            id="city"
            type="text"
            autoComplete="address-level2"
          />
        </Field>

        <Field label="State" htmlFor="state">
          <Input
            {...register('state')}
            id="state"
            type="text"
            autoComplete="address-level1"
          />
        </Field>

        <Field label="Zip" htmlFor="zip">
          <Input
            {...register('zip')}
            id="zip"
            type="text"
            autoComplete="postal-code"
          />
        </Field>

        <Field label="Country" htmlFor="country">
          <select
            {...register('country')}
            id="country"
            autoComplete="country-name"
            className={selectClass}
          >
            {countries.map((country) => (
              <option key={country}>{country}</option>
            ))}
          </select>
        </Field>

        <hr className="col-span-1 my-1 border-border sm:col-span-2" />

        <Field label="Company" htmlFor="company">
          <Input
            {...register('company')}
            id="company"
            type="text"
            autoComplete="organization"
          />
        </Field>

        <Field label="Job title" htmlFor="title">
          <Input
            {...register('title')}
            id="title"
            type="text"
            autoComplete="organization-title"
          />
        </Field>
      </div>

      <div className="mt-6 flex items-center justify-end gap-3">
        <Button type="button" variant="ghost">
          Cancel
        </Button>
        <Button type="submit">Save</Button>
      </div>
    </form>
  )
}

export default AccountDetails
