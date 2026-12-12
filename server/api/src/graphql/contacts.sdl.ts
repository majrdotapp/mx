export const schema = gql`
  enum ContactType {
    ARTIST
    FAN
  }

  type Contact {
    id: UUID!
    createdAt: DateTime!
    updatedAt: DateTime!

    firstName: String
    lastName: String
    company: String
    title: String
    email: String
    phone: String
    country: String
    street: String
    street2: String
    city: String
    state: String
    zip: String
    birthday: Date
    type: ContactType
  }

  input ContactInput {
    firstName: String
    lastName: String
    company: String
    title: String
    email: String
    phone: String
    country: String
    street: String
    street2: String
    city: String
    state: String
    zip: String
    birthday: Date
  }

  type Mutation {
    updateContact(id: UUID!, input: ContactInput!): Contact! @requireAuth
  }
`
