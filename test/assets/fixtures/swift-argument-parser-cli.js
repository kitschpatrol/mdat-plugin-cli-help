#!/usr/bin/env node

// Replays the Swift Argument Parser help output captured by ./swift/capture.sh,
// so tests can invoke the captured CLIs and recurse into their subcommands
// without a Swift toolchain. The first argument picks the CLI, e.g.
// `swift-argument-parser-cli.js kitchen-sink config --help` prints
// `../help-supported/kitchen-sink config --help.txt`.

import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const helpDirectory = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	'..',
	'help-supported',
)
const invocation = process.argv.slice(2).join(' ')
const helpFile = path.join(helpDirectory, `${invocation}.txt`)

if (invocation.endsWith('--help') && fs.existsSync(helpFile)) {
	process.stdout.write(fs.readFileSync(helpFile, 'utf8'))
} else {
	// Swift Argument Parser's exit code for usage errors
	process.stderr.write(`Error: No captured help output for "${invocation}"\n`)
	process.exitCode = 64
}
