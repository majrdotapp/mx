#!/bin/sh

set -ex

# ./node_modules/.bin/rw-server $@
./node_modules/.bin/rw-server --side web --port ${PORT} $@
# yarn rw serve web --port ${PORT} $@
