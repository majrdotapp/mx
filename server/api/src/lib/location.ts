import {
  AddressType,
  Client,
  PlaceAutocompleteType,
} from '@googlemaps/google-maps-services-js'

import { captureException } from 'src/lib/sentry'

const client = new Client({})

const isEmpty = (q) => !q?.trim().length

const isZipCode = (q) => /^\d{5}(?:[-\s]\d{4})?$/.test(q)

export const locationSearch = async (q: string, sessionToken?: string) => {
  if (isEmpty(q)) {
    return []
  }

  try {
    if (isZipCode(q)) {
      const response = await client.geocode({
        params: {
          key: process.env.GOOGLE_MAPS_API_KEY,
          address: q,
        },
      })

      return (
        response.data?.results?.map((r) => ({
          description: r.formatted_address,
          placeId: r.place_id,
        })) || []
      )
    } else {
      const response = await client.placeAutocomplete({
        params: {
          key: process.env.GOOGLE_MAPS_API_KEY,
          input: q,
          sessiontoken: sessionToken,
          language: 'en',
          types: PlaceAutocompleteType.cities,
        },
      })

      return (
        response.data?.predictions?.map((p) => ({
          description: p.description,
          placeId: p.place_id,
        })) || []
      )
    }
  } catch (error) {
    captureException(error)
    console.log('⚠️⚠️⚠️', error)

    return []
  }
}

export const getLocationByPlaceId = async (placeId: string) => {
  try {
    const response = await client.placeDetails({
      params: {
        key: process.env.GOOGLE_MAPS_API_KEY,
        place_id: placeId,
        fields: ['formatted_address', 'geometry', 'address_component'],
      },
    })

    const location = response.data.result

    return {
      placeId,
      description: location.formatted_address,
      city: location.address_components.find((c) =>
        c.types.includes(AddressType.locality)
      )?.long_name,
      state: location.address_components.find((c) =>
        c.types.includes(AddressType.administrative_area_level_1)
      )?.long_name,
      country: location.address_components.find((c) =>
        c.types.includes(AddressType.country)
      )?.short_name,
      postcode: location.address_components.find((c) =>
        c.types.includes(AddressType.postal_code)
      )?.long_name,
      latitude: location.geometry.location.lat,
      longitude: location.geometry.location.lng,
    }
  } catch (error) {
    captureException(error)
    console.log('⚠️⚠️⚠️', error)

    return null
  }
}
