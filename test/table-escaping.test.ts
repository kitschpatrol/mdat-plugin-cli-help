import { expandString } from 'mdat'
import { describe, expect, it } from 'vitest'
import type { ProgramInfo } from '../src/utilities/parsers/index'
import { helpObjectToMarkdown } from '../src/utilities/help-object-to-markdown'
import { helpStringToObject } from '../src/utilities/help-string-to-object'

/** Consecutive lines starting with a pipe */
const TABLE_REGEX = /^\|.*(?:\n\|.*)*/gmv

/**
 * Pipes in every value that ends up in a table cell, plus a description and
 * usage that should not be escaped since they're outside of tables.
 */
const pipeProgramInfo: ProgramInfo = {
	arguments: ['<file|glob>'],
	commandName: 'pipe-cli',
	commands: [
		{
			arguments: ['<text|file>'],
			commandName: 'embed',
			description: 'Embed text | a file',
			parentCommandName: 'pipe-cli',
		},
		{
			commandName: 'check',
			description: 'Check || pipes',
			parentCommandName: 'pipe-cli',
		},
	],
	description: 'A CLI with | pipes.',
	options: [
		{
			aliases: ['-m'],
			arguments: ['<text|file>'],
			defaultValue: 'x|y',
			description: 'Message to embed | with a pipe',
			flags: ['--message'],
			type: 'string',
		},
		{
			choices: ['json|yaml', 'toml'],
			defaultValue: 'json|yaml',
			description: 'Output | format',
			flags: ['--format'],
		},
		{
			defaultValue: 'a | b',
			description: 'Separator with spaces',
			flags: ['--separator'],
			type: 'string',
		},
		{
			description: String.raw`Pattern, already escaped: a\|b`,
			flags: ['--pattern'],
			type: 'string',
		},
	],
	positionals: [
		{
			arguments: ['<file|glob>'],
			defaultValue: '*.md|*.txt',
			description: 'File | glob to process',
			required: false,
			type: 'string|string[]',
		},
	],
}

/**
 * Help output with pipes in descriptions, arguments, defaults, and choices, as
 * printed by each supported CLI framework.
 */
const pipeHelpStrings = {
	commander: `Usage: pipe-cli [options] [command] [file|glob]

A CLI with | pipes.

Arguments:
  file|glob                  Path or glob | pattern (default: "a|b")

Options:
  -m, --message <text|file>  Message to embed | with a pipe (default: "x|y")
  --format <format>          Output | format (choices: "json|yaml", "toml", default: "json|yaml")
  -h, --help                 display help for command

Commands:
  embed <text|file>          Embed text | a file
  help [command]             display help for command`,
	meow: `
  A CLI with | pipes.

  Usage
    $ pipe-cli <file|glob>

  Options
    --message, -m <text|file>  Message to embed | with a pipe
    --format                   Output | format (json|yaml)
    --help, -h                 Show help
`,
	yargs: `pipe-cli <file|glob> [options]

A CLI with | pipes.

Commands:
  pipe-cli <file|glob>        Process a file | glob  [default]
  pipe-cli embed <text|file>  Embed text | a file

Positionals:
  file|glob  Path or glob | pattern  [string] [default: "a|b"]

Options:
      --version  Show version number  [boolean]
  -m, --message  Message to embed | with a pipe  [string] [default: "x|y"]
      --format   Output | format  [choices: "json|yaml", "toml"] [default: "json|yaml"]
      --help     Show help  [boolean]`,
}

/**
 * Split a Markdown table row into trimmed cells. A pipe preceded by an odd
 * number of backslashes is escaped, as in remark, which mdat uses to parse rule
 * output. (GitHub is more lenient, and also keeps a pipe preceded by an even
 * number of backslashes in the cell.)
 */
function splitTableRow(row: string): string[] {
	const cells: string[] = []
	let cell = ''
	let isEscaped = false

	for (const character of row) {
		if (character === '|' && !isEscaped) {
			cells.push(cell.trim())
			cell = ''
		} else {
			cell += character
		}

		isEscaped = character === '\\' && !isEscaped
	}

	cells.push(cell.trim())

	// Drop the empty strings outside the leading and trailing pipes
	return cells.slice(1, -1)
}

/**
 * Get the cells of every table in a Markdown string, checking that every row
 * has as many cells as its header. Separator rows are dropped, since their
 * width varies with the padding remark adds when serializing.
 */
function getWellFormedTables(markdown: string): string[][][] {
	const tables = (markdown.match(TABLE_REGEX) ?? []).map((table) => {
		const [header, , ...rows] = table.split('\n').map((row) => splitTableRow(row))
		for (const row of rows) {
			expect(row).toHaveLength(header!.length)
		}

		return [header!, ...rows]
	})

	expect(tables.length).toBeGreaterThan(0)
	return tables
}

describe('table cell escaping', () => {
	it('should escape pipes in every kind of table cell', () => {
		const markdown = helpObjectToMarkdown(structuredClone(pipeProgramInfo))

		expect(markdown).toContain(
			[
				'| Positional Argument | Description | Type | Default |',
				'| --- | --- | --- | --- |',
				'| `<file\\|glob>` | File \\| glob to process _(Optional.)_ | `string\\|string[]` | `*.md\\|*.txt` |',
			].join('\n'),
		)

		expect(markdown).toContain(
			[
				'| Command | Argument | Description |',
				'| --- | --- | --- |',
				'| `embed` | `<text\\|file>` | Embed text \\| a file |',
				'| `check` |  | Check \\|\\| pipes |',
			].join('\n'),
		)

		expect(markdown).toContain(
			[
				'| Option | Argument | Description | Type | Default |',
				'| --- | --- | --- | --- | --- |',
				'| `--message`<br>`-m` | `<text\\|file>` | Message to embed \\| with a pipe | `string` | `x\\|y` |',
				'| `--format` |  | Output \\| format | `json\\|yaml` `toml` | `json\\|yaml` |',
				'| `--separator` |  | Separator with spaces | `string` | a \\| b |',
				// Left as is, since escaping it again as `\\|` would end the cell in remark
				'| `--pattern` |  | Pattern, already escaped: a\\|b | `string` |  |',
			].join('\n'),
		)

		expect(getWellFormedTables(markdown).map(([header]) => header!.length)).toEqual([4, 3, 5])

		// Pipes outside of tables are not escaped
		expect(markdown).toContain('\n\nA CLI with | pipes.\n\n')
		expect(markdown).toContain('\npipe-cli <file|glob>\n')
	})

	it('should leave table cells without pipes unchanged', () => {
		const markdown = helpObjectToMarkdown({
			commandName: 'plain-cli',
			options: [{ description: 'A lone backslash \\ stays', flags: ['--plain'] }],
		})

		expect(markdown).toContain('| `--plain` | A lone backslash \\ stays |')
	})

	for (const [parserName, helpString] of Object.entries(pipeHelpStrings)) {
		it(`should render pipes in ${parserName} help output as single table cells`, () => {
			const programInfo = helpStringToObject(helpString)
			expect(programInfo).toBeDefined()

			const cells = getWellFormedTables(helpObjectToMarkdown(programInfo!)).flatMap((table) =>
				table.flat(),
			)
			expect(cells).toContain('Message to embed \\| with a pipe')
			expect(cells).toContain('`<text\\|file>`')
		})
	}

	it('should keep every table cell intact through mdat expansion', async () => {
		const markdown = helpObjectToMarkdown(structuredClone(pipeProgramInfo))

		// Mdat parses rule output with remark, then serializes the whole document
		const expanded = await expandString('<!-- pipe-tables -->', {
			'pipe-tables': { content: () => markdown },
		})

		expect(getWellFormedTables(expanded.toString())).toEqual(getWellFormedTables(markdown))
	})
})
