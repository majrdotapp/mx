#!/usr/bin/env node

const worker = require('../api/dist/scripts/worker.js')
const args = require('yargs/yargs')(process.argv.slice(2)).argv
require('dotenv').config({ path: '../.env.defaults' })
worker.default({ args })
