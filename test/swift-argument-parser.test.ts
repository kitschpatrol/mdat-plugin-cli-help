import { expandString } from 'mdat'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import cliHelpPlugin from '../src'
import { getHelpMarkdown } from '../src/utilities/get-help-markdown'
import { helpObjectToMarkdown } from '../src/utilities/help-object-to-markdown'
import { helpStringToObject } from '../src/utilities/help-string-to-object'
import parsers from '../src/utilities/parsers/index'

const cliHelpRule = cliHelpPlugin['cli-help']
const parse = parsers['swift-argument-parser']

const importMetaDirname = path.dirname(fileURLToPath(import.meta.url))
const helpDirectory = `${importMetaDirname}/assets/help-supported`
const swiftFixturesDirectory = `${importMetaDirname}/assets/fixtures/swift`
const replayCliPath = `${importMetaDirname}/assets/fixtures/swift-argument-parser-cli.js`

// Help output in ./assets/help-supported captured by ./assets/fixtures/swift/capture.sh
const swiftSampleNames = new Set([
	'aphex --help',
	'aphex album-info --help',
	'aphex export --help',
	'aphex interactive --help',
	'aphex photo-info --help',
	'color --help',
	'default-as-flag --help',
	'kitchen-sink --help',
	'kitchen-sink build --help',
	'kitchen-sink clean --help',
	'kitchen-sink config --help',
	'kitchen-sink config get --help',
	'kitchen-sink config set --help',
	'kitchen-sink doctor --help',
	'math --help',
	'math add --help',
	'math stats --help',
	'math stats average --help',
	'math stats quantiles --help',
	'repeat --help',
	'roll --help',
	'test-cli --help',
	'test-cli greet --help',
	'test-cli serve --help',
])

function readSample(name: string, directory = helpDirectory): string {
	return fs.readFileSync(`${directory}/${name}.txt`, 'utf8')
}

const otherSampleNames = fs
	.readdirSync(helpDirectory)
	.filter((file) => file.endsWith('.txt'))
	.map((file) => path.basename(file, '.txt'))
	.filter((name) => !swiftSampleNames.has(name))

describe('swift argument parser detection', () => {
	it('should have captured help output for every swift sample', () => {
		const missingNames = [...swiftSampleNames].filter(
			(name) => !fs.existsSync(`${helpDirectory}/${name}.txt`),
		)
		expect(missingNames).toEqual([])
		expect(otherSampleNames.length).toBeGreaterThan(0)
	})

	for (const name of swiftSampleNames) {
		it(`should select the swift argument parser for "${name}"`, () => {
			const helpText = readSample(name)
			expect(helpStringToObject(helpText)).toEqual(parse(helpText))
		})
	}

	for (const name of otherSampleNames) {
		it(`should reject help output from other frameworks: "${name}"`, () => {
			expect(() => parse(readSample(name))).toThrow()
		})
	}

	it('should reject similar help formats', () => {
		// Clap 3 puts the usage on its own line, and indents rows by four spaces
		const clapHelp = [
			'myapp 1.0',
			'Does awesome things',
			'',
			'USAGE:',
			'    myapp [OPTIONS] <INPUT>',
			'',
			'ARGS:',
			'    <INPUT>    Sets the input file to use',
			'',
			'OPTIONS:',
			'    -c, --config <FILE>    Sets a custom config file',
			'    -h, --help             Print help information',
		].join('\n')
		expect(() => parse(clapHelp)).toThrow()
		expect(helpStringToObject(clapHelp)).toBeUndefined()

		// Rows must be indented by exactly two spaces
		expect(() => parse('USAGE: tool\n\nOPTIONS:\n    -h, --help    Show help.\n')).toThrow()

		// Text that isn't a section header, row, or continuation
		expect(() =>
			parse('USAGE: tool\n\nOPTIONS:\n  -h, --help              Show help.\n\nThanks!\n'),
		).toThrow()
	})

	it('should require usage and at least one section', () => {
		expect(() => parse('OVERVIEW: Does a thing.\n\nOPTIONS:\n  -h, --help\n')).toThrow()
		expect(() => parse('OVERVIEW: Does a thing.\n\nUSAGE: tool\n')).toThrow()
		expect(() => parse('USAGE: [<options>]\n\nOPTIONS:\n  -h, --help\n')).toThrow()
	})

	it('should parse help output with windows line endings', () => {
		const helpText = readSample('aphex export --help')
		expect(parse(helpText.replaceAll('\n', '\r\n'))).toEqual(parse(helpText))
	})
})

describe('swift argument parser format', () => {
	it('should parse commands and subcommands', () => {
		const aphex = parse(readSample('aphex --help'))
		expect(aphex.commandName).toBe('aphex')
		expect(aphex.subcommandName).toBeUndefined()
		expect(aphex.description).toBe(
			'Query and export images and albums from your macOS Photos.app library',
		)
		expect(aphex.arguments).toEqual(['<subcommand>'])
		expect(aphex.positionals).toBeUndefined()
		expect(aphex.commands).toEqual([
			{
				commandName: 'album-info',
				description:
					'Get album information for given identifiers (UUID, album name, or album path)',
				parentCommandName: 'aphex',
			},
			{
				commandName: 'photo-info',
				description:
					'Get photo asset information for given identifiers (UUID, file name, image title, album name, or photo path)',
				parentCommandName: 'aphex',
			},
			{
				commandName: 'export',
				description: 'Export photos for given identifiers to a destination directory',
				parentCommandName: 'aphex',
			},
			{
				commandName: 'interactive',
				description: 'Start an interactive session that accepts commands from stdin',
				parentCommandName: 'aphex',
			},
		])

		const aphexExport = parse(readSample('aphex export --help'))
		expect(aphexExport.commandName).toBe('aphex')
		expect(aphexExport.subcommandName).toBe('export')
		expect(aphexExport.arguments).toEqual(['[<options>]', '<identifiers> ...'])
		expect(aphexExport.commands).toBeUndefined()

		const configSet = parse(readSample('kitchen-sink config set --help'))
		expect(configSet.commandName).toBe('kitchen-sink config')
		expect(configSet.subcommandName).toBe('set')
	})

	it('should split labels from abstracts at the label column', () => {
		const options = parse(readSample('aphex export --help')).options!
		const option = (flag: string) => options.find((o) => o.flags?.includes(flag))

		// Padded to the label column
		expect(option('--case-sensitive')).toEqual({
			aliases: ['-c'],
			description: 'Case sensitive matching',
			flags: ['--case-sensitive'],
		})

		// One character short of the label column, separated by a single space
		expect(option('--bit-depth')).toEqual({
			arguments: ['<bit-depth>'],
			description: 'Bits per channel, 8 or 16 (requires --format tiff)',
			flags: ['--bit-depth'],
		})

		// Too long for the label column, with the abstract on the next line
		expect(option('--destination')).toEqual({
			aliases: ['-d'],
			arguments: ['<destination>'],
			description: 'Destination directory for exported photos (defaults to current directory)',
			flags: ['--destination'],
		})

		// Without an abstract
		const quantiles = parse(readSample('math stats quantiles --help'))
		expect(quantiles.options?.find((o) => o.flags?.includes('--file'))).toEqual({
			arguments: ['<file>'],
			flags: ['--file'],
		})
		expect(quantiles.positionals?.[0]).toEqual({ arguments: ['one-of-four'], required: false })
	})

	it('should extract values and defaults', () => {
		const exportOptions = parse(readSample('aphex export --help')).options!
		expect(exportOptions.find((o) => o.flags?.includes('--color-profile'))).toEqual({
			arguments: ['<color-profile>'],
			choices: ['original', 'most-compatible', 'display-p3', 'srgb', 'adobe-rgb'],
			description: 'Color profile of rendered photos (requires --format)',
			flags: ['--color-profile'],
		})

		const buildOptions = parse(readSample('kitchen-sink build --help')).options!
		const option = (flag: string) => buildOptions.find((o) => o.flags?.includes(flag))

		// Values and default wrapped across lines
		expect(option('--format')).toEqual({
			arguments: ['<format>'],
			choices: ['json', 'yaml', 'text'],
			defaultValue: 'text',
			description: 'Format of the build report.',
			flags: ['--format'],
		})

		expect(option('--message')?.defaultValue).toBe('built with care')

		// Optional-value options keep their "default as flag" in the description
		expect(option('--jobs')).toEqual({
			arguments: ['[<jobs>]'],
			description: 'Number of parallel jobs to run. (default as flag: auto)',
			flags: ['--jobs'],
		})

		// Without an abstract
		const serve = parse(readSample('test-cli serve --help'))
		expect(serve.positionals).toEqual([
			{
				arguments: ['port'],
				defaultValue: '3000',
				description: 'Port to listen on',
				required: false,
			},
		])
	})

	it('should parse flag names', () => {
		const buildOptions = parse(readSample('kitchen-sink build --help')).options!
		const option = (flag: string) => buildOptions.find((o) => o.flags?.includes(flag))

		// Inversions and enumerable flags
		expect(option('--color')).toEqual({
			defaultValue: '--color',
			description: 'Colorize the output.',
			flags: ['--color', '--no-color'],
		})
		expect(option('--balanced')).toEqual({
			defaultValue: '--balanced',
			description: 'How hard to compress the build products.',
			flags: ['--fast', '--balanced', '--best'],
		})

		// Several names, and single-dash long names
		expect(option('--directory')).toMatchObject({
			aliases: ['-C'],
			arguments: ['<directory>'],
			flags: ['--directory', '--dir'],
		})
		expect(option('-dry-run')).toMatchObject({ flags: ['-dry-run'] })
		expect(option('--help')).toMatchObject({ aliases: ['-h', '-?'], flags: ['--help'] })
		expect(option('--tag')).toMatchObject({ arguments: ['<tag>'] })

		// Hidden options aren't shown
		expect(option('--secret')).toBeUndefined()
	})

	it('should include discussions in descriptions', () => {
		const exportOptions = parse(readSample('aphex export --help')).options!
		expect(exportOptions.find((o) => o.flags?.includes('--format'))).toEqual({
			aliases: ['-f'],
			arguments: ['<format>'],
			choices: ['jpeg', 'png', 'tiff', 'heic'],
			description:
				'Re-render photos with their edits at full quality and save them in this format, like File > Export in Photos.app\nWithout this option the image file already stored in the library is copied as is, which for edited photos is a compressed JPEG or HEIC. Rendering uses private Photos APIs.',
			flags: ['--format'],
		})

		// Discussion with paragraphs
		const buildOptions = parse(readSample('kitchen-sink build --help')).options!
		expect(buildOptions.find((o) => o.flags?.includes('--timeout'))?.description).toBe(
			'Seconds to wait before giving up.\nUse zero to wait forever.\nWaiting forever is not recommended.',
		)

		// Enumerated values become choices, including one description that wraps
		expect(buildOptions.find((o) => o.flags?.includes('--level'))).toEqual({
			arguments: ['<level>'],
			choices: ['low', 'medium', 'high'],
			defaultValue: 'medium',
			description:
				'Optimization level.\n`low`: Spend as little time as possible.\n`medium`: A balance of speed and size.\n`high`: Spend as much time as it takes to produce the smallest possible output.',
			flags: ['--level'],
		})

		// Enumerated values after a preamble
		const colorOptions = parse(readSample('color --help')).options!
		expect(colorOptions.find((o) => o.flags?.includes('--second'))).toEqual({
			arguments: ['<second>'],
			choices: ['red', 'blue', 'yellow'],
			description:
				'Your second favorite color.\nThis is optional.\n`red`: A red color.\n`blue`: A blue color.\n`yellow`: A yellow color.',
			flags: ['--second'],
		})

		// Discussion without enumerated values
		const rollOptions = parse(readSample('roll --help')).options!
		expect(rollOptions.find((o) => o.flags?.includes('--sides'))?.description).toBe(
			'Rolls an <m>-sided dice.\nUse this option to override the default value of a six-sided die.',
		)
	})

	it('should parse overviews', () => {
		// Help banners are skipped, and discussion paragraphs are kept
		expect(parse(readSample('kitchen-sink --help')).description).toBe(
			"Exercise every corner of Swift Argument Parser's help output.\n\nThis discussion is intentionally long, so that it wraps across several lines at the default terminal width of eighty columns.\n\nIt also has a second paragraph.",
		)

		expect(parse(readSample('default-as-flag --help')).description).toBe(
			'A utility demonstrating defaultAsFlag options.\n\nThis command shows how defaultAsFlag options can work both as flags and as options with values.',
		)

		// No overview
		const repeat = parse(readSample('repeat --help'))
		expect(repeat.description).toBeUndefined()
		expect(repeat.commandName).toBe('repeat')
	})

	it('should keep consecutive examples on separate lines through mdat expansion', async () => {
		// Excerpt from `cardio --help`
		const helpText = [
			'OVERVIEW: Read and edit macOS Contacts.',
			'',
			'Start with cardio auth, which asks macOS for access.',
			'',
			'  cardio search rivera',
			'  cardio get ID --json',
			'  cardio update ID --set jobTitle=Director',
			'',
			'Contact data arrives on stdin and results leave on stdout. A lone - in',
			'place of a search value or a list of identifiers reads it from stdin.',
			'',
			'USAGE: cardio <subcommand>',
			'',
			'OPTIONS:',
			'  -h, --help              Show help information.',
		].join('\n')
		const markdown = helpObjectToMarkdown(parse(helpText))
		const expanded = await expandString('<!-- example -->', { example: markdown })

		expect(expanded.toString()).toContain(
			[
				'Start with cardio auth, which asks macOS for access.',
				'',
				'```sh',
				'cardio search rivera',
				'cardio get ID --json',
				'cardio update ID --set jobTitle=Director',
				'```',
				'',
				'Contact data arrives on stdin and results leave on stdout. A lone - in place of a search value or a list of identifiers reads it from stdin.',
			].join('\n'),
		)
	})

	it('should unwrap long examples and preserve relative indentation', () => {
		const helpText = [
			'OVERVIEW: Run a command.',
			'',
			'  tool run --input file.json',
			'--verbose',
			'  tool run <<EOF',
			'  {',
			'    "name": "example"',
			'  }',
			'  EOF',
			'',
			'USAGE: tool run [<options>]',
			'',
			'OPTIONS:',
			'  -h, --help              Show help information.',
		].join('\n')

		expect(parse(helpText).description).toBe(
			'Run a command.\n\n```sh\ntool run --input file.json --verbose\ntool run <<EOF\n{\n  "name": "example"\n}\nEOF\n```',
		)
	})

	it('should parse subcommand lists', () => {
		const math = parse(readSample('math --help'))
		expect(math.commands).toEqual([
			{
				commandName: 'add',
				default: true,
				description: 'Print the sum of the values.',
				parentCommandName: 'math',
			},
			{
				aliases: ['mul'],
				commandName: 'multiply',
				description: 'Print the product of the values.',
				parentCommandName: 'math',
			},
			{
				commandName: 'stats',
				description: 'Calculate descriptive statistics.',
				parentCommandName: 'math',
			},
		])

		const mathStats = parse(readSample('math stats --help'))
		expect(mathStats.commands?.map((command) => command.parentCommandName)).toEqual([
			'math stats',
			'math stats',
			'math stats',
		])

		// A default subcommand with aliases too long for the label column, and
		// grouped subcommands. Hidden subcommands aren't shown.
		const kitchenSink = parse(readSample('kitchen-sink --help'))
		expect(kitchenSink.commands).toEqual([
			{
				aliases: ['b', 'make'],
				commandName: 'build',
				default: true,
				description: 'Build the project from the given sources.',
				parentCommandName: 'kitchen-sink',
			},
			{
				commandName: 'config',
				description: 'Read and write configuration values.',
				parentCommandName: 'kitchen-sink',
			},
			{
				aliases: ['rm'],
				commandName: 'clean',
				description: 'Remove build products.',
				parentCommandName: 'kitchen-sink',
			},
		])

		// Options from titled option groups
		expect(kitchenSink.options?.map((option) => option.flags)).toEqual([
			['--verbose'],
			['--directory', '--dir'],
			['--version'],
			['--help'],
		])
	})

	it('should infer whether positionals are required from the usage', () => {
		expect(parse(readSample('aphex export --help')).positionals).toEqual([
			{
				arguments: ['identifiers'],
				description: 'Photo or album identifiers (UUIDs, filenames, album names, or photo paths)',
				required: true,
			},
		])

		expect(parse(readSample('aphex album-info --help')).positionals?.[0]?.required).toBe(false)

		expect(parse(readSample('kitchen-sink build --help')).positionals).toEqual([
			{
				arguments: ['target'],
				defaultValue: 'debug',
				description: 'Name of the build target.',
				required: false,
			},
			{
				arguments: ['sources'],
				description: 'Source files to compile.',
				required: true,
			},
		])

		expect(parse(readSample('kitchen-sink config set --help')).positionals).toEqual([
			{ arguments: ['key'], description: 'The configuration key.', required: true },
			{ arguments: ['value'], description: 'The new value.', required: true },
		])
	})

	it('should keep every line of a custom usage', () => {
		const clean = parse(readSample('kitchen-sink clean --help'))
		expect(clean.commandName).toBe('kitchen-sink')
		expect(clean.subcommandName).toBe('clean')
		expect(clean.arguments).toEqual(['[--all]\nkitchen-sink clean <paths> ...'])

		// Only required if every form of the command requires it
		expect(clean.positionals?.[0]?.required).toBe(false)

		expect(helpObjectToMarkdown(clean)).toContain(
			'```txt\nkitchen-sink clean [--all]\nkitchen-sink clean <paths> ...\n```',
		)
	})

	it('should render multi-line descriptions and command aliases in tables', () => {
		const markdown = helpObjectToMarkdown(parse(readSample('kitchen-sink build --help')))
		expect(markdown).toContain(
			'| `--timeout` | `<timeout>` | Seconds to wait before giving up.<br>Use zero to wait forever.<br>Waiting forever is not recommended. |  | `30` |',
		)

		const rootMarkdown = helpObjectToMarkdown(parse(readSample('kitchen-sink --help')))
		expect(rootMarkdown).toContain(
			'| `build`<br>`b`<br>`make` | Build the project from the given sources. _(Default command.)_ |',
		)
		expect(rootMarkdown).toContain(
			'If no command is provided, `kitchen-sink build` is run by default.',
		)
	})
})

describe('swift argument parser line wrapping', () => {
	for (const name of ['aphex export --help', 'kitchen-sink --help', 'kitchen-sink build --help']) {
		it(`should parse "${name}" identically at any terminal width`, () => {
			const atDefaultWidth = parse(readSample(name))
			const atNarrowWidth = parse(readSample(name, `${swiftFixturesDirectory}/columns-50`))
			const atWideWidth = parse(readSample(name, `${swiftFixturesDirectory}/columns-200`))

			expect(atNarrowWidth).toEqual(atDefaultWidth)
			expect(atWideWidth).toEqual(atDefaultWidth)
		})
	}
})

describe('swift argument parser invocation', { timeout: 60_000 }, () => {
	it('should recursively resolve subcommand help', async () => {
		const helpMarkdown = await getHelpMarkdown(replayCliPath, '--help', undefined, ['kitchen-sink'])

		expect(helpMarkdown.startsWith('##### Command: `kitchen-sink`')).toBe(true)
		for (const subcommand of ['build', 'config', 'config get', 'config set', 'clean']) {
			expect(helpMarkdown).toContain(`##### Subcommand: \`kitchen-sink ${subcommand}\``)
		}

		// Hidden subcommands and the generated help subcommand aren't listed
		expect(helpMarkdown).not.toContain('kitchen-sink doctor')
		expect(helpMarkdown).not.toContain('kitchen-sink help')

		expect(helpMarkdown).toMatchSnapshot()
	})

	it('should respect the depth limit', async () => {
		const helpMarkdown = await getHelpMarkdown(replayCliPath, '--help', 2, ['kitchen-sink'])
		expect(helpMarkdown).toContain('Subcommand: `kitchen-sink config`')
		expect(helpMarkdown).not.toContain('Subcommand: `kitchen-sink config set`')
	})

	it('should document aphex', async () => {
		// @ts-expect-error - Types not narrowing...
		// eslint-disable-next-line ts/no-unsafe-assignment
		const helpMarkdown = await cliHelpRule.content({
			command: replayCliPath,
			parser: 'swift-argument-parser',
			subcommand: 'aphex',
		})

		expect(helpMarkdown).toContain('##### Command: `aphex`')
		for (const subcommand of ['album-info', 'photo-info', 'export', 'interactive']) {
			expect(helpMarkdown).toContain(`##### Subcommand: \`aphex ${subcommand}\``)
		}

		expect(helpMarkdown).toMatchSnapshot()
	})

	it('should fall back to raw output when another parser is requested', async () => {
		const helpMarkdown = await getHelpMarkdown(
			replayCliPath,
			'--help',
			undefined,
			['aphex'],
			'yargs',
		)
		expect(helpMarkdown.startsWith('```txt\nOVERVIEW: Query and export')).toBe(true)
	})
})
