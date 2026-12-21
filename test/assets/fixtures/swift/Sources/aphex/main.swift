// Replica of the command definitions in
// https://github.com/kitschpatrol/aphex/blob/main/native/aphex-swift/Sources/Aphex.swift
// with the Photos.app functionality removed, so its help output can be
// generated on any platform.

import ArgumentParser

enum RenderFormat: String, CaseIterable, ExpressibleByArgument {
    case jpeg
    case png
    case tiff
    case heic
}

enum RenderColorProfile: String, CaseIterable, ExpressibleByArgument {
    case original
    case mostCompatible = "most-compatible"
    case displayP3 = "display-p3"
    case srgb
    case adobeRGB = "adobe-rgb"
}

struct BackgroundColor: ExpressibleByArgument {
    init?(argument: String) {}
}

struct aphex: ParsableCommand {
    static let configuration = CommandConfiguration(
        abstract: "Query and export images and albums from your macOS Photos.app library",
        version: "1.0.0",
        subcommands: [AlbumInfo.self, PhotoInfo.self, Export.self, Interactive.self]
    )
}

struct Interactive: ParsableCommand {
    static let configuration = CommandConfiguration(
        commandName: "interactive",
        abstract: "Start an interactive session that accepts commands from stdin"
    )
}

struct AlbumInfo: ParsableCommand {
    static let configuration = CommandConfiguration(
        commandName: "album-info",
        abstract:
            "Get album information for given identifiers (UUID, album name, or album path)"
    )

    @Flag(name: .shortAndLong, help: "Case sensitive matching")
    var caseSensitive = false

    @Argument(
        help:
            "Album identifiers (UUIDs, album names, or album paths). If no identifiers are provided, returns all albums in the library."
    )
    var identifiers: [String] = []
}

struct PhotoInfo: ParsableCommand {
    static let configuration = CommandConfiguration(
        commandName: "photo-info",
        abstract:
            "Get photo asset information for given identifiers (UUID, file name, image title, album name, or photo path)"
    )

    @Flag(name: .shortAndLong, help: "Case sensitive matching")
    var caseSensitive = false

    @Argument(
        help:
            "Photo or album identifiers (UUIDs, file names, album names, image titles, or photo paths). If no identifiers are provided, returns all photos in the library."
    )
    var identifiers: [String] = []
}

struct Export: ParsableCommand {
    static let configuration = CommandConfiguration(
        abstract: "Export photos for given identifiers to a destination directory"
    )

    @Flag(name: .shortAndLong, help: "Case sensitive matching")
    var caseSensitive = false

    @Flag(name: .shortAndLong, help: "Always export original files (ignoring edits)")
    var originals = false

    @Option(name: .shortAndLong, help: "Destination directory for exported photos (defaults to current directory)")
    var destination: String?

    @Option(
        name: .shortAndLong,
        help: ArgumentHelp(
            "Re-render photos with their edits at full quality and save them in this format, like File > Export in Photos.app",
            discussion:
                "Without this option the image file already stored in the library is copied as is, which for edited photos is a compressed JPEG or HEIC. Rendering uses private Photos APIs."
        )
    )
    var format: RenderFormat?

    @Option(help: "JPEG quality from 0 to 1 (requires --format jpeg)")
    var quality: Double?

    @Option(help: "Bits per channel, 8 or 16 (requires --format tiff)")
    var bitDepth: Int?

    @Option(help: "Color profile of rendered photos (requires --format)")
    var colorProfile: RenderColorProfile?

    @Option(help: "Scale rendered photos down to fit this width in pixels (requires --format)")
    var maxWidth: Int?

    @Option(help: "Scale rendered photos down to fit this height in pixels (requires --format)")
    var maxHeight: Int?

    @Flag(help: "Write the title, caption, and keywords to rendered photos (requires --format)")
    var includeMetadata = false

    @Flag(help: "Keep location metadata in rendered photos (requires --format)")
    var includeLocation = false

    @Flag(
        help: ArgumentHelp(
            "Keep the transparency of rendered photos (requires --format png or tiff)",
            discussion:
                "Photos.app flattens transparent photos onto white when it exports them. This renders such photos twice, so it is slower."
        )
    )
    var preserveAlpha = false

    @Option(
        help: ArgumentHelp(
            "Flatten the transparency of rendered photos onto this color instead of white, as six hexadecimal digits like ff8800 (requires --format)",
            discussion:
                "The color goes underneath after the edits are applied, so it comes out exactly as given. This renders such photos twice, so it is slower."
        )
    )
    var background: BackgroundColor?

    @Argument(
        help:
            "Photo or album identifiers (UUIDs, filenames, album names, or photo paths)"
    )
    var identifiers: [String]
}

aphex.main()
