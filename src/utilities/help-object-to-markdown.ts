import type { Command, ProgramInfo } from './parsers/index'

/**
 * Default Markdown heading level of the command and subcommand headings, one
 * below the rule's default `#### Commands` section heading.
 */
export const DEFAULT_HEADING_LEVEL = 5

/**
 * A pipe preceded by an even number of backslashes (including none), which
 * would otherwise end a table cell.
 */
const UNESCAPED_PIPE_REGEX = /(?<!\\)((?:\\\\)*)\|/gv

type CommandContext = {
	canRecurse: boolean
	commandsOnly: boolean
	defaultCommand?: Command
	fullCommandName: string
	hasMultipleSubcommands: boolean
	isTopLevel: boolean
	topLevelCommand?: Command
}

/**
 * Converts a ProgramInfo object extracted by one of the help parsers into a big
 * beautiful Markdown table.
 *
 * @param programInfo - Parsed help output
 * @param depthRemaining - Remaining subcommand recursion depth
 * @param headingLevel - Markdown heading level of the command heading
 */
export function helpObjectToMarkdown(
	programInfo: ProgramInfo,
	depthRemaining: number = Number.MAX_SAFE_INTEGER,
	headingLevel = DEFAULT_HEADING_LEVEL,
): string {
	const markdownLines: string[] = []
	const commandContext = determineCommandContext(programInfo, depthRemaining)

	markdownLines.push(formatSectionTitle(commandContext, headingLevel))

	// Note side-effects, might modify programInfo.commands
	// eslint-disable-next-line unicorn/prefer-single-call
	markdownLines.push(formatDescription(programInfo, commandContext))

	if (commandContext.hasMultipleSubcommands && commandContext.canRecurse) {
		markdownLines.push(listTopLevelCommands(commandContext.fullCommandName))
	}

	if (commandContext.defaultCommand?.commandName !== undefined) {
		markdownLines.push(formatDefaultCommandNotice(commandContext))
	}

	markdownLines.push(formatUsage(programInfo, commandContext))

	if (programInfo.positionals && !commandContext.commandsOnly) {
		markdownLines.push(
			toMarkdownTable(
				['Positional Argument', 'Description', 'Type', 'Default'],
				programInfo.positionals.map((positional) => [
					positional.arguments ? [positional.arguments.map((a) => `\`${a}\``)].join(' ') : '',
					`${positional.description ?? ''}${positional.required === undefined ? '' : positional.required ? ' _(Required.)_' : ' _(Optional.)_'}`,
					positional.type === undefined || positional.type === '' ? '' : `\`${positional.type}\``,
					// Don't print as code if it contains a space
					positional.defaultValue === undefined || positional.defaultValue === ''
						? ''
						: positional.defaultValue.includes(' ')
							? positional.defaultValue
							: `\`${positional.defaultValue}\``,
				]),
			),
		)
	}

	if (programInfo.commands) {
		markdownLines.push(
			toMarkdownTable(
				['Command', 'Argument', 'Description'],
				programInfo.commands.map((command) => [
					// Combine name and aliases
					[command.commandName ?? (command.default ? '[default]' : ''), ...(command.aliases ?? [])]
						.map((name) => `\`${name}\``)
						.join('<br>'),
					command.arguments ? command.arguments.map((argument) => `\`${argument}\``).join(' ') : '',
					`${command.description ?? ''}${command.default ? ' _(Default command.)_' : ''}`,
				]),
			),
		)
	}

	if (programInfo.options && !commandContext.commandsOnly) {
		markdownLines.push(
			toMarkdownTable(
				['Option', 'Argument', 'Description', 'Type', 'Default'],
				programInfo.options.map((option) => [
					// Combine flags and aliases
					option.flags === undefined && option.aliases === undefined
						? ''
						: [...(option.flags ?? []), ...(option.aliases ?? [])]
								.map((flag) => `\`${flag}\``)
								.join('<br>'),

					option.arguments ? option.arguments.map((argument) => `\`${argument}\``).join(' ') : '',

					option.description ?? '',

					// Choices override types, since they're more specific
					// Type is kind of weird in relation to arguments...
					option.choices
						? option.choices.map((choice) => `\`${choice}\``).join(' ')
						: option.type === undefined || option.type === ''
							? ''
							: `\`${option.type}\``,

					// Don't print as code if it contains a space, unless it's a choice option
					option.defaultValue === undefined || option.defaultValue === ''
						? ''
						: option.defaultValue.includes(' ') && option.choices === undefined
							? option.defaultValue
							: `\`${option.defaultValue}\``,
				]),
			),
		)
	}

	if (commandContext.canRecurse && commandContext.hasMultipleSubcommands) {
		markdownLines.push('_See the sections below for more information on each subcommand._')
	}

	return markdownLines.join('\n\n')
}

function determineCommandContext(programInfo: ProgramInfo, depthRemaining: number): CommandContext {
	const isTopLevel = programInfo.subcommandName === undefined
	const hasMultipleSubcommands = (programInfo.commands?.length ?? 0) > 1
	const canRecurse = depthRemaining > 1
	const defaultCommand = programInfo.commands?.find((command) => command.default)
	const topLevelCommand = programInfo.commands?.find((command) => command.commandName === undefined)
	const fullCommandName =
		programInfo.subcommandName === undefined || programInfo.subcommandName === ''
			? programInfo.commandName
			: `${programInfo.commandName} ${programInfo.subcommandName}`
	const commandsOnly =
		canRecurse && hasMultipleSubcommands && defaultCommand?.commandName !== undefined

	return {
		canRecurse,
		commandsOnly,
		defaultCommand,
		fullCommandName,
		hasMultipleSubcommands,
		isTopLevel,
		topLevelCommand,
	}
}

// Formatters

function formatSectionTitle(context: CommandContext, headingLevel: number): string {
	const commandPrefix = context.isTopLevel ? 'Command' : 'Subcommand'
	const headingPrefix = '#'.repeat(headingLevel)
	return `${headingPrefix} ${commandPrefix}: \`${context.fullCommandName}\``
}

function formatDescription(programInfo: ProgramInfo, context: CommandContext): string {
	const topLevelDescription = context.topLevelCommand?.description
	if (topLevelDescription !== undefined && topLevelDescription !== '' && context.isTopLevel) {
		// Prune the top level command from the commands list, since it's described above
		programInfo.commands = programInfo.commands?.filter((c) => c !== context.topLevelCommand)
		return topLevelDescription
	}

	return programInfo.description ?? ''
}

function listTopLevelCommands(fullCommandName: string): string {
	return `This section lists top-level commands for \`${fullCommandName}\`.`
}

function formatDefaultCommandNotice(context: CommandContext): string {
	return `If no command is provided, \`${context.defaultCommand?.parentCommandName} ${context.defaultCommand?.commandName}\` is run by default.`
}

function formatUsage(programInfo: ProgramInfo, context: CommandContext): string {
	const usageArguments = context.topLevelCommand?.arguments
		? ` ${context.topLevelCommand.arguments.join(' ')}`
		: programInfo.arguments
			? ` ${programInfo.arguments.join(' ')}`
			: ''
	return `Usage:\n\n\`\`\`txt\n${context.fullCommandName}${usageArguments}\n\`\`\``
}

// Helpers

function toMarkdownTable(header: string[], rows: string[][]): string {
	// Clean empty columns
	const emptyColumnsIndexes = findEmptyColumns(rows)
	// Array methods rather than iterator helpers, which are measurably slower here
	const columnIndexes = header
		.map((_, index) => index)
		.filter((index) => !emptyColumnsIndexes.includes(index))

	let markdown = ''
	markdown += `| ${columnIndexes.map((index) => header[index]).join(' | ')} |\n`
	markdown += `| ${columnIndexes.map(() => '---').join(' | ')} |\n`
	for (const row of rows) {
		// Pick and escape cells in one pass, since a separate filter pass is measurably slower
		const line = columnIndexes.map((index) => escapeTableCell(row[index] ?? '')).join(' | ')
		// Newlines in cells would end the table row. Checking first is much faster
		// than replacing, since few rows have them.
		markdown += `| ${line.includes('\n') ? line.replaceAll('\n', '<br>') : line} |\n`
	}

	return markdown
}

/**
 * Escape pipes in table cell content so they don't split the cell. This
 * includes pipes in code spans, since GFM splits cells before parsing inline
 * content, then reads `\|` as a literal pipe, even in code.
 *
 * A pipe already preceded by an odd number of backslashes is left alone: GitHub
 * would keep it in the cell either way, but remark (which mdat uses to parse
 * rule output) reads `\\|` as an escaped backslash followed by a cell
 * delimiter.
 */
function escapeTableCell(cell: string): string {
	// Most cells have no pipes, so skip the regex for them
	return cell.includes('|') ? cell.replaceAll(UNESCAPED_PIPE_REGEX, String.raw`$1\|`) : cell
}

function findEmptyColumns(rows: string[][]): number[] {
	const emptyColumnsIndexes: number[] = []

	// Assume all rows have the same number of columns as the first row
	const numberColumns = rows[0]?.length ?? 0

	for (let columnIndex = 0; columnIndex < numberColumns; columnIndex++) {
		const isColumnEmpty = rows.every((row) => row[columnIndex] === '')

		if (isColumnEmpty) {
			emptyColumnsIndexes.push(columnIndex)
		}
	}

	return emptyColumnsIndexes
}
