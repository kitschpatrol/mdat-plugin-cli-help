import { helpStringToObject as helpStringToObjectCommander } from './commander'
import { helpStringToObject as helpStringToObjectMeow } from './meow'
import { helpStringToObject as helpStringToObjectSwiftArgumentParser } from './swift-argument-parser'
import { helpStringToObject as helpStringToObjectYargs } from './yargs'

export type Command = {
	aliases?: string[]
	arguments?: string[]
	commandName?: string
	default?: boolean
	description?: string
	parentCommandName?: string
}

export type Positional = {
	arguments?: string[]
	defaultValue?: string
	description?: string
	required?: boolean
	type?: string
}

export type Option = {
	aliases?: string[]
	arguments?: string[]
	choices?: string[]
	defaultValue?: string
	description?: string
	flags?: string[]
	type?: string
}

export type ProgramInfo = {
	arguments?: string[]
	commandName: string
	commands?: Command[]
	description?: string
	options?: Option[]
	positionals?: Positional[]
	subcommandName?: string // E.g. calling help on a subcommand
}

// Commander first since it has a strict "Usage:" prefix check that prevents false positives.
// Swift Argument Parser second since it has a similarly strict "USAGE:" prefix check.
// Yargs third since it's the most common format.
// Meow last since it has the simplest grammar.
/* eslint-disable perfectionist/sort-objects */
const parsers = {
	commander: helpStringToObjectCommander,
	'swift-argument-parser': helpStringToObjectSwiftArgumentParser,
	yargs: helpStringToObjectYargs,
	meow: helpStringToObjectMeow,
}
/* eslint-enable perfectionist/sort-objects */

export type ParserName = keyof typeof parsers

/**
 * Parser selection strategy for help output. `'auto'` tries all parsers in
 * order, a specific parser name tries only that parser, and `'none'` skips
 * parsing so the raw help output is rendered as-is.
 */
export type ParserOption = 'auto' | 'none' | ParserName

export default parsers

// Helper functions for the parsers

/**
 * Get the command and subcommand from a command string.
 */
export function getCommandParts(wholeCommand: string | undefined): {
	command: string
	subcommand: string | undefined
} {
	if (wholeCommand === undefined) {
		throw new Error('Could not find "commandName" entry in help')
	}

	const parts = wholeCommand.split(' ')

	// Check for invalid input: non-array or empty array
	if (parts.length === 0) {
		throw new Error('Could not find "commandName" entry in help')
	}

	if (parts.length === 1) {
		return { command: wholeCommand, subcommand: undefined }
	}

	const subcommand = parts.at(-1) // Get the last element
	const command = parts.slice(0, -1).join(' ') // Get everything up to the last element
	return { command, subcommand }
}
