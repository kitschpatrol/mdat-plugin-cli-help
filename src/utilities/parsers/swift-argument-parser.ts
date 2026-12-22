import type { Command, Option, Positional, ProgramInfo } from './index'
import { getCommandParts } from './index'

// Swift Argument Parser lays out its help output in fixed columns rather than
// with delimiters, so this parser works line by line, using the layout
// constants from its `HelpGenerator`, instead of tokenizing with Chevrotain
// like the other parsers.
//
// https://github.com/apple/swift-argument-parser/blob/main/Sources/ArgumentParser/Usage/HelpGenerator.swift

/** Indentation of each row's label. */
const ROW_INDENT = 2

/**
 * Column where each row's abstract starts. Wrapped abstract lines are indented
 * to it, and labels too long to fit before it push the abstract to the next
 * line.
 */
const LABEL_COLUMN_WIDTH = 26

/** Indentation of an argument's discussion. */
const DISCUSSION_INDENT = 8

/** Indentation of the wrapped lines of an enumerated value's description. */
const ENUMERATED_DESCRIPTION_INDENT = LABEL_COLUMN_WIDTH + 2

const OVERVIEW_PREFIX = 'OVERVIEW: '
const USAGE_PREFIX = 'USAGE: '
const DEFAULT_SUBCOMMAND_SUFFIX = ' (default)'

const ROW_REGEX = /^ {2}\S/v
const CONTINUATION_REGEX = /^ {3,}\S/v
const SECTION_HEADER_REGEX = /^\S.*:$/v
const UPPERCASE_LETTER_REGEX = /\p{Lu}/v
const SUBCOMMAND_SECTION_REGEX = /(?:^| )SUBCOMMANDS$/v
const SUBCOMMAND_HINT_REGEX = /^ {2}See '.+' for detailed help\.$/v
const LABEL_CONTINUATION_REGEX = /^(?:\[?<|-|\(default\)$)/v
const OPTION_LABEL_REGEX = /^(?<names>.+?)(?: (?<argument>\[?<[^>]+>\]?))?$/v
const OPTION_NAME_SEPARATOR_REGEX = /, |\//v
const SHORT_NAME_REGEX = /^-[^\-]$/v
const POSITIONAL_LABEL_REGEX = /^<(?<name>.+)>$/v
const VALUES_REGEX = /^values: (?<values>.*?)(?:; (?<rest>default(?: as flag)?: .*))?$/v
const NEWLINE_REGEX = /\r?\n/v

const METADATA_MARKERS = ['(values: ', '(default: ', '(default as flag: '] as const

type Row = {
	/** Wrapped abstract lines, trimmed, with `''` for blank lines */
	abstract: string[]
	/** Discussion lines with their indentation, with `''` for blank lines */
	discussion: string[]
	label: string
}

type Section = {
	rows: Row[]
	title: string
}

type Metadata = {
	defaultAsFlag?: string
	defaultValue?: string
	description?: string
	values?: string[]
}

type Discussion = {
	text?: string
	values: Array<{ description: string; value: string }>
}

/**
 * Converts an unstructured help string emitted from a CLI tool built with
 * Apple's `swift-argument-parser` package and turns it into a structured POJO
 * describing the command.
 */
export function helpStringToObject(helpString: string): ProgramInfo {
	const lines = helpString.split(NEWLINE_REGEX).map((line) => line.trimEnd())

	// Skip any help banner above the overview or usage
	const startIndex = lines.findIndex(
		(line) => line.startsWith(OVERVIEW_PREFIX) || line.startsWith(USAGE_PREFIX),
	)
	if (startIndex === -1) {
		throw new Error(
			'Not a Swift Argument Parser help string (no "OVERVIEW:" or "USAGE:" line found)',
		)
	}

	// The usage line ends the overview, since the overview's discussion could
	// include lines that look like section headers
	const usageIndex = lines.findIndex(
		(line, index) => index >= startIndex && line.startsWith(USAGE_PREFIX),
	)
	if (usageIndex === -1) {
		throw new Error('Could not find "USAGE:" line in Swift Argument Parser help string')
	}

	const description = parseOverview(lines.slice(startIndex, usageIndex))

	const usageLines = [lines[usageIndex]!.slice(USAGE_PREFIX.length)]
	let sectionsIndex = usageIndex + 1
	// Lines of a custom multi-line usage string get a hanging indent
	while (lines[sectionsIndex]?.startsWith(' '.repeat(USAGE_PREFIX.length))) {
		usageLines.push(lines[sectionsIndex]!.trim())
		sectionsIndex++
	}

	const { commandName: fullCommandName, usageArguments } = parseUsage(usageLines)
	const { command: commandName, subcommand: subcommandName } = getCommandParts(fullCommandName)

	const sections = parseSections(lines.slice(sectionsIndex))
	if (sections.length === 0) {
		throw new Error('Could not find any sections in Swift Argument Parser help string')
	}

	const commands: Command[] = []
	const options: Option[] = []
	const positionals: Positional[] = []

	for (const section of sections) {
		const isSubcommandSection = SUBCOMMAND_SECTION_REGEX.test(section.title)
		for (const row of section.rows) {
			if (isSubcommandSection) {
				commands.push(parseCommand(row, fullCommandName))
			} else if (row.label.startsWith('<')) {
				positionals.push(parsePositional(row, usageLines))
			} else if (row.label.startsWith('-')) {
				options.push(parseOption(row))
			} else {
				throw new Error(`Unrecognized "${row.label}" row in "${section.title}" section`)
			}
		}
	}

	return {
		arguments: usageArguments,
		commandName,
		commands: commands.length > 0 ? commands : undefined,
		description,
		options: options.length > 0 ? options : undefined,
		positionals: positionals.length > 0 ? positionals : undefined,
		subcommandName,
	}
}

// Sections -------------------------------------------------------------------

/**
 * Group the lines after the usage into sections of rows, each with its label,
 * wrapped abstract, and discussion.
 */
function parseSections(lines: string[]): Section[] {
	const sections: Section[] = []
	let section: Section | undefined
	let row: Row | undefined
	let isAfterBlankLine = false

	for (const line of lines) {
		if (line === '') {
			isAfterBlankLine = true
			continue
		}

		if (isSectionHeader(line)) {
			section = { rows: [], title: line.slice(0, -1) }
			sections.push(section)
			row = undefined
		} else if (SUBCOMMAND_HINT_REGEX.test(line)) {
			// E.g. "  See 'math help <subcommand>' for detailed help."
			section = undefined
			row = undefined
		} else if (ROW_REGEX.test(line)) {
			if (section === undefined) {
				throw new Error(`Found row outside of a section: "${line}"`)
			}

			row = parseRowStart(line)
			section.rows.push(row)
		} else if (CONTINUATION_REGEX.test(line)) {
			if (row === undefined) {
				throw new Error(`Found indented line outside of a row: "${line}"`)
			}

			// Abstract lines come first and are indented to the label column,
			// discussion lines follow with less indentation, though enumerated value
			// descriptions in a discussion wrap past the label column
			if (row.discussion.length === 0 && getIndent(line) >= LABEL_COLUMN_WIDTH) {
				if (isAfterBlankLine) {
					row.abstract.push('')
				}

				row.abstract.push(line.trim())
			} else {
				if (isAfterBlankLine && row.discussion.length > 0) {
					row.discussion.push('')
				}

				row.discussion.push(line)
			}
		} else {
			throw new Error(`Unexpected line in Swift Argument Parser help string: "${line}"`)
		}

		isAfterBlankLine = false
	}

	return sections
}

/**
 * Section headers are titles in upper case followed by a colon, like
 * `OPTIONS:`, or `GLOBAL OPTIONS:` for a titled option group.
 */
function isSectionHeader(line: string): boolean {
	return (
		SECTION_HEADER_REGEX.test(line) &&
		line === line.toUpperCase() &&
		UPPERCASE_LETTER_REGEX.test(line)
	)
}

/**
 * Split the first line of a row into its label and the start of its abstract.
 */
function parseRowStart(line: string): Row {
	const content = line.slice(ROW_INDENT)

	// Labels never contain consecutive spaces, so padding to the label column
	// separates the label from the abstract...
	const paddingIndex = content.indexOf('  ')
	if (paddingIndex !== -1) {
		return {
			abstract: [content.slice(paddingIndex).trimStart()],
			discussion: [],
			label: content.slice(0, paddingIndex),
		}
	}

	// ...except when the label is one character short of the label column,
	// which leaves a single space. A longer label with a space in that position
	// continues past it instead, and its abstract starts on the next line.
	if (line.length > LABEL_COLUMN_WIDTH && line[LABEL_COLUMN_WIDTH - 1] === ' ') {
		const shortLabel = line.slice(ROW_INDENT, LABEL_COLUMN_WIDTH - 1)
		const rest = line.slice(LABEL_COLUMN_WIDTH)
		if (!shortLabel.endsWith(',') && !LABEL_CONTINUATION_REGEX.test(rest)) {
			return { abstract: [rest], discussion: [], label: shortLabel }
		}
	}

	return { abstract: [], discussion: [], label: content }
}

// Rows -----------------------------------------------------------------------

function parseCommand(row: Row, parentCommandName: string): Command {
	const isDefault = row.label.endsWith(DEFAULT_SUBCOMMAND_SUFFIX)
	const label = isDefault ? row.label.slice(0, -DEFAULT_SUBCOMMAND_SUFFIX.length) : row.label
	const [commandName, ...aliases] = label.split(', ')

	return {
		aliases: aliases.length > 0 ? aliases : undefined,
		commandName,
		default: isDefault || undefined,
		description: joinText([joinLines(row.abstract), parseDiscussion(row.discussion).text], '\n'),
		parentCommandName,
	}
}

function parsePositional(row: Row, usageLines: string[]): Positional {
	const name = POSITIONAL_LABEL_REGEX.exec(row.label)?.groups?.name ?? row.label
	const { defaultAsFlag, defaultValue, description, values } = parseMetadata(
		joinLines(row.abstract),
	)

	// Positionals don't have choices, so their values stay in the description
	const metadata = [
		values === undefined ? undefined : `values: ${values.join(', ')}`,
		defaultAsFlag === undefined ? undefined : `default as flag: ${defaultAsFlag}`,
	].filter((part) => part !== undefined)

	return {
		arguments: [name],
		defaultValue,
		description: joinText(
			[
				joinText([description, metadata.length > 0 ? `(${metadata.join('; ')})` : undefined]),
				parseDiscussion(row.discussion).text,
			],
			'\n',
		),
		required: isPositionalRequired(name, usageLines),
	}
}

/**
 * The help rows don't say whether a positional is required, but the usage
 * brackets optional ones. A custom usage might list several forms of the
 * command, so a positional is only required if every form requires it.
 */
function isPositionalRequired(name: string, usageLines: string[]): boolean | undefined {
	const required = new Set([`<${name}> ...`, `<${name}>`])
	const optional = new Set([`[<${name}> ...]`, `[<${name}>]`])
	const forms = usageLines.map((line) => {
		const tokens = tokenizeUsage(line)
		return tokens.some((token) => optional.has(token))
			? 'optional'
			: tokens.some((token) => required.has(token))
				? 'required'
				: 'absent'
	})

	return forms.every((form) => form === 'absent')
		? undefined
		: forms.every((form) => form === 'required')
}

function parseOption(row: Row): Option {
	const { argument, names } = OPTION_LABEL_REGEX.exec(row.label)?.groups ?? {}
	if (names === undefined) {
		throw new Error(`Could not parse option label "${row.label}"`)
	}

	// Names are separated by commas, or by slashes for inversions like
	// `--color/--no-color` and enumerable flags like `--fast/--best`
	const allNames = names.split(OPTION_NAME_SEPARATOR_REGEX)
	const aliases = allNames.filter((name) => SHORT_NAME_REGEX.test(name))
	const flags = allNames.filter((name) => !SHORT_NAME_REGEX.test(name))

	const { defaultAsFlag, defaultValue, description, values } = parseMetadata(
		joinLines(row.abstract),
	)
	const discussion = parseDiscussion(row.discussion)

	// Enumerated value descriptions replace the "(values: ...)" list
	const choices =
		values ??
		(discussion.values.length > 0 ? discussion.values.map(({ value }) => value) : undefined)

	return {
		aliases: aliases.length > 0 ? aliases : undefined,
		arguments: argument === undefined ? undefined : [argument],
		choices,
		defaultValue,
		description: joinText(
			[
				joinText([
					description,
					// Unlike a default value, this only applies when the option is passed
					// without a value, so it stays in the description
					defaultAsFlag === undefined ? undefined : `(default as flag: ${defaultAsFlag})`,
				]),
				discussion.text,
				...discussion.values.map(({ description: valueDescription, value }) =>
					valueDescription === '' ? undefined : `\`${value}\`: ${valueDescription}`,
				),
			],
			'\n',
		),
		flags: flags.length > 0 ? flags : undefined,
	}
}

// Text -----------------------------------------------------------------------

/**
 * Split the generated "(values: ...; default: ...)" suffix from an abstract.
 */
function parseMetadata(abstract: string): Metadata {
	const fallback = { description: abstract === '' ? undefined : abstract }
	if (!abstract.endsWith(')')) {
		return fallback
	}

	// The suffix is the last of these markers, since the abstract could contain
	// one too
	const start = Math.max(...METADATA_MARKERS.map((marker) => abstract.lastIndexOf(marker)))
	if (start === -1 || (start > 0 && abstract[start - 1] !== ' ')) {
		return fallback
	}

	let rest = abstract.slice(start + 1, -1)
	let values: string[] | undefined

	if (rest.startsWith('values: ')) {
		const groups = VALUES_REGEX.exec(rest)?.groups
		values = groups?.values?.split(', ')
		rest = groups?.rest ?? ''
	}

	const description = abstract.slice(0, start).trimEnd()
	const metadata: Metadata = {
		description: description === '' ? undefined : description,
		values,
	}

	if (rest.startsWith('default: ')) {
		metadata.defaultValue = rest.slice('default: '.length)
	} else if (rest.startsWith('default as flag: ')) {
		metadata.defaultAsFlag = rest.slice('default as flag: '.length)
	} else if (rest !== '') {
		return fallback
	}

	return metadata
}

/**
 * Parse an argument's discussion, which is either static text or a list of
 * enumerated values and their descriptions, optionally after a preamble.
 */
function parseDiscussion(lines: string[]): Discussion {
	const textLines: string[] = []
	const values: Array<{ description: string[]; value: string }> = []
	const descriptionPrefix = ' '.repeat(LABEL_COLUMN_WIDTH)

	for (let index = 0; index < lines.length; index++) {
		const line = lines[index]!
		const indent = getIndent(line)
		const nextLine = lines[index + 1]

		if (indent === DISCUSSION_INDENT && isEnumeratedValueLine(line)) {
			// A value that fits before the label column, like
			// "        red               - A red color."
			values.push({
				description: [line.slice(LABEL_COLUMN_WIDTH + 1).trim()],
				value: line.slice(DISCUSSION_INDENT, LABEL_COLUMN_WIDTH).trim(),
			})
		} else if (
			indent === DISCUSSION_INDENT &&
			nextLine?.startsWith(descriptionPrefix) &&
			isEnumeratedValueLine(nextLine)
		) {
			// A value too long to fit, with its description on the next line
			values.push({
				description: [nextLine.slice(LABEL_COLUMN_WIDTH + 1).trim()],
				value: line.trim(),
			})
			index++
		} else if (values.length > 0 && indent >= ENUMERATED_DESCRIPTION_INDENT) {
			values.at(-1)!.description.push(line.trim())
		} else {
			textLines.push(line.trim())
		}
	}

	return {
		text: joinText(
			splitParagraphs(textLines).map((paragraph) => joinLines(paragraph)),
			'\n',
		),
		values: values.map(({ description, value }) => ({
			description: joinLines(description),
			value,
		})),
	}
}

/**
 * Enumerated value descriptions start with a hyphen at the label column.
 */
function isEnumeratedValueLine(line: string): boolean {
	const marker = line.slice(LABEL_COLUMN_WIDTH)
	return line[LABEL_COLUMN_WIDTH - 1] === ' ' && (marker === '-' || marker.startsWith('- '))
}

/**
 * The overview's abstract and discussion, unwrapped into paragraphs.
 */
function parseOverview(lines: string[]): string | undefined {
	if (lines.length === 0) {
		return undefined
	}

	const overviewLines = [lines[0]!.slice(OVERVIEW_PREFIX.length), ...lines.slice(1)]
	return joinText(
		splitParagraphs(overviewLines).map((paragraph) => formatOverviewParagraph(paragraph)),
		'\n\n',
	)
}

function formatOverviewParagraph(lines: string[]): string {
	let indent = getIndent(lines[0]!)
	if (indent === 0) {
		return joinLines(lines)
	}

	// Treat an indented paragraph as a shell example. Swift wraps long lines
	// back to column zero, so only indented lines start new lines of code.
	const code: string[] = []
	for (const line of lines) {
		const lineIndent = getIndent(line)
		if (lineIndent === 0) {
			code[code.length - 1] += ` ${line}`
		} else {
			indent = Math.min(indent, lineIndent)
			code.push(line)
		}
	}

	return ['```sh', ...code.map((line) => line.slice(indent)), '```'].join('\n')
}

/**
 * Split the command name from the arguments in the usage.
 */
function parseUsage(usageLines: string[]): {
	commandName: string
	usageArguments: string[] | undefined
} {
	const [firstLine = '', ...otherLines] = usageLines
	const tokens = tokenizeUsage(firstLine)

	// The command name is every word before the first argument
	const argumentIndex = tokens.findIndex(
		(token) => token.startsWith('[') || token.startsWith('<') || token.startsWith('-'),
	)
	const nameTokens = argumentIndex === -1 ? tokens : tokens.slice(0, argumentIndex)

	if (nameTokens.length === 0) {
		throw new Error('Could not find command name in Swift Argument Parser usage')
	}

	const usageArguments = argumentIndex === -1 ? [] : tokens.slice(argumentIndex)

	// Keep the additional lines of a custom multi-line usage string so the whole
	// usage is rendered
	if (otherLines.length > 0) {
		const lastIndex = usageArguments.length - 1
		const otherText = otherLines.map((line) => `\n${line}`).join('')
		if (lastIndex === -1) {
			usageArguments.push(otherText)
		} else {
			usageArguments[lastIndex] += otherText
		}
	}

	return {
		commandName: nameTokens.join(' '),
		usageArguments: usageArguments.length > 0 ? usageArguments : undefined,
	}
}

/**
 * Split a usage line on spaces outside of brackets, so `[--kind <kind>]` stays
 * one token, and attach repetition ellipses to the preceding argument.
 */
function tokenizeUsage(text: string): string[] {
	const tokens: string[] = []
	let depth = 0
	let token = ''

	const pushToken = () => {
		if (token === '...' && tokens.length > 0) {
			tokens[tokens.length - 1] += ` ${token}`
		} else if (token !== '') {
			tokens.push(token)
		}

		token = ''
	}

	for (const character of text) {
		if (character === ' ' && depth === 0) {
			pushToken()
			continue
		}

		if (character === '[' || character === '<') {
			depth++
		} else if ((character === ']' || character === '>') && depth > 0) {
			depth--
		}

		token += character
	}

	pushToken()
	return tokens
}

// Helpers --------------------------------------------------------------------

function getIndent(line: string): number {
	return line.length - line.trimStart().length
}

/**
 * Unwrap lines, ignoring blank ones.
 */
function joinLines(lines: string[]): string {
	return lines.filter((line) => line !== '').join(' ')
}

/**
 * Split lines into paragraphs at blank lines.
 */
function splitParagraphs(lines: string[]): string[][] {
	const paragraphs: string[][] = [[]]
	for (const line of lines) {
		if (line === '') {
			paragraphs.push([])
		} else {
			paragraphs.at(-1)!.push(line)
		}
	}

	return paragraphs.filter((paragraph) => paragraph.length > 0)
}

/**
 * Join the defined, non-empty parts. Descriptions use newlines to separate an
 * abstract from its discussion.
 */
function joinText(parts: Array<string | undefined>, separator = ' '): string | undefined {
	const text = parts.filter((part) => part !== undefined && part !== '').join(separator)
	return text === '' ? undefined : text
}
