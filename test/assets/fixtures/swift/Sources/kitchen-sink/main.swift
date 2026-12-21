// Exercises as much of Swift Argument Parser's help output as practical:
// banners, discussions, titled option groups, grouped and nested subcommands,
// aliases, default subcommands, flag inversions, enumerable flags, array and
// optional-value options, enumerated value descriptions, and long labels.

import ArgumentParser

enum OutputFormat: String, CaseIterable, ExpressibleByArgument {
    case json
    case yaml
    case text
}

enum Compression: String, EnumerableFlag {
    case fast
    case balanced
    case best
}

enum Level: String, CaseIterable, ExpressibleByArgument {
    case low
    case medium
    case high

    var defaultValueDescription: String {
        switch self {
        case .low: return "Spend as little time as possible."
        case .medium: return "A balance of speed and size."
        case .high: return "Spend as much time as it takes to produce the smallest possible output."
        }
    }
}

struct GlobalOptions: ParsableArguments {
    @Flag(name: .shortAndLong, help: "Enable verbose output.")
    var verbose = false

    @Option(
        name: [.customShort("C"), .long, .customLong("dir")],
        help: "Change to this directory before doing anything else.")
    var directory: String?
}

struct OutputOptions: ParsableArguments {
    @Option(help: "Format of the build report.")
    var format: OutputFormat = .text

    @Option(name: .customLong("configuration-file-path"), help: "Path to a configuration file that overrides the defaults.")
    var configurationFilePath: String?
}

struct KitchenSink: ParsableCommand {
    static let configuration = CommandConfiguration(
        commandName: "kitchen-sink",
        abstract: "Exercise every corner of Swift Argument Parser's help output.",
        discussion: """
            This discussion is intentionally long, so that it wraps across several lines at the default terminal width of eighty columns.

            It also has a second paragraph.
            """,
        helpBanner: "Kitchen Sink Industries\n(c) 2026, all rights reserved",
        version: "1.2.3",
        subcommands: [Build.self, Config.self],
        groupedSubcommands: [
            CommandGroup(name: "Maintenance", subcommands: [Clean.self, Doctor.self])
        ],
        defaultSubcommand: Build.self,
        helpNames: [.short, .long, .customShort("?")]
    )

    @OptionGroup(title: "Global Options")
    var globals: GlobalOptions
}

struct Build: ParsableCommand {
    static let configuration = CommandConfiguration(
        abstract: "Build the project from the given sources.",
        aliases: ["b", "make"]
    )

    @OptionGroup(title: "Global Options")
    var globals: GlobalOptions

    @OptionGroup(title: "Output Options")
    var output: OutputOptions

    @Argument(help: "Name of the build target.")
    var target: String = "debug"

    @Argument(help: "Source files to compile.")
    var sources: [String]

    @Flag(inversion: .prefixedNo, help: "Colorize the output.")
    var color = true

    @Flag(help: "How hard to compress the build products.")
    var compression: Compression = .balanced

    @Option(name: .customLong("tag"), help: "Tag to apply to the build. Repeat to add more than one.")
    var tags: [String] = []

    @Option(defaultAsFlag: "auto", help: "Number of parallel jobs to run.")
    var jobs: String?

    @Flag(name: .customLong("dry-run", withSingleDash: true), help: "Print what would happen without doing anything.")
    var dryRun = false

    @Option(help: "Optimization level.")
    var level: Level = .medium

    @Option(help: "Message to embed in the build.")
    var message: String = "built with care"

    @Option(
        help: ArgumentHelp(
            "Seconds to wait before giving up.",
            discussion: """
                Use zero to wait forever.

                Waiting forever is not recommended.
                """
        ))
    var timeout: Int = 30

    @Option(help: .hidden)
    var secret: String?
}

struct Config: ParsableCommand {
    static let configuration = CommandConfiguration(
        abstract: "Read and write configuration values.",
        subcommands: [Get.self, Set.self]
    )

    struct Get: ParsableCommand {
        static let configuration = CommandConfiguration(abstract: "Print a configuration value.")

        @Argument(help: "The configuration key.")
        var key: String
    }

    struct Set: ParsableCommand {
        static let configuration = CommandConfiguration(abstract: "Set a configuration value.")

        @Flag(name: .shortAndLong, help: "Write to the global configuration file instead of the local one.")
        var global = false

        @Argument(help: "The configuration key.")
        var key: String

        @Argument(help: "The new value.")
        var value: String
    }
}

struct Clean: ParsableCommand {
    static let configuration = CommandConfiguration(
        abstract: "Remove build products.",
        usage: """
            kitchen-sink clean [--all]
            kitchen-sink clean <paths> ...
            """,
        aliases: ["rm"]
    )

    @Flag(help: "Remove everything, including caches.")
    var all = false

    @Argument(help: "Specific paths to remove.")
    var paths: [String] = []
}

struct Doctor: ParsableCommand {
    static let configuration = CommandConfiguration(
        abstract: "Diagnose problems with the environment.",
        shouldDisplay: false
    )
}

KitchenSink.main()
