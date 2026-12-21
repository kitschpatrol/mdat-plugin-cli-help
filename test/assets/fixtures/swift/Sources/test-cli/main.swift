// Swift Argument Parser equivalent of the Commander, Yargs, and Meow
// normalization fixtures in this directory.

import ArgumentParser

struct TestCli: ParsableCommand {
    static let configuration = CommandConfiguration(
        commandName: "test-cli",
        abstract: "A test CLI for normalization verification.",
        version: "1.0.0",
        subcommands: [Greet.self, Serve.self]
    )

    @Option(name: .shortAndLong, help: "Name to greet")
    var name: String = "world"

    @Flag(help: "Enable verbose output")
    var verbose = false
}

struct Greet: ParsableCommand {
    static let configuration = CommandConfiguration(abstract: "Greet someone by name")

    @Argument(help: "Name of the person to greet")
    var name: String
}

struct Serve: ParsableCommand {
    static let configuration = CommandConfiguration(abstract: "Start a server")

    @Argument(help: "Port to listen on")
    var port: Int = 3000
}

TestCli.main()
