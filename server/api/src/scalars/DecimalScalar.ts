import { Decimal } from 'decimal.js'
import { GraphQLScalarType } from 'graphql'
import { Kind } from 'graphql/language'

export const DecimalDefinition = 'scalar Decimal'

export const DecimalResolver = new GraphQLScalarType({
  name: 'Decimal',
  description:
    'The `Decimal` scalar type to represent arbitrary-precision decimal values',

  serialize(value) {
    // value sent to the client
    return new Decimal(value).toString()
  },

  parseValue(value) {
    // value from the client
    let parsedValue
    try {
      parsedValue = new Decimal(value)
    } catch {
      throw new TypeError(`${String(value)} is not a valid decimal value.`)
    }

    return parsedValue
  },

  parseLiteral(ast) {
    if (ast.kind !== Kind.STRING) {
      throw new TypeError(`${String(ast.value)} is not a valid decimal value.`)
    }

    return Decimal(ast.value)
  },
})
