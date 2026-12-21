#!/usr/bin/env bash

# Builds the Swift Argument Parser fixture CLIs in this package, plus the
# example CLIs that ship with Swift Argument Parser, and writes their `--help`
# output to ../../help-supported.
#
# Requires a Swift 6 toolchain. COLUMNS is unset, and output is piped, so help
# is wrapped at Swift Argument Parser's default width of 80 columns, the same as
# when the cli-help rule invokes a command.

set -euo pipefail

cd "$(dirname "$0")"
output_directory="$(cd ../../help-supported && pwd)"

swift build --configuration release
bin_path="$(swift build --configuration release --show-bin-path)"

# The examples aren't products of the swift-argument-parser package, so build
# them from its checkout
examples_package=".build/checkouts/swift-argument-parser"
swift build --configuration release --package-path "$examples_package"
examples_bin_path="$(swift build --configuration release --package-path "$examples_package" --show-bin-path)"

capture() {
	local executable="$1"
	local name="$2"
	shift 2
	env -u COLUMNS "$executable" "$@" --help > "$output_directory/$name --help.txt" < /dev/null
}

for subcommand in "" album-info photo-info export interactive; do
	# shellcheck disable=SC2086 # Intentional splitting to omit the empty subcommand
	capture "$bin_path/aphex" "aphex${subcommand:+ $subcommand}" $subcommand
done

for subcommand in "" build config "config get" "config set" clean doctor; do
	# shellcheck disable=SC2086
	capture "$bin_path/kitchen-sink" "kitchen-sink${subcommand:+ $subcommand}" $subcommand
done

for subcommand in "" greet serve; do
	# shellcheck disable=SC2086
	capture "$bin_path/test-cli" "test-cli${subcommand:+ $subcommand}" $subcommand
done

for command in "math" "math add" "math stats" "math stats average" "math stats quantiles" "color" "default-as-flag" "repeat" "roll"; do
	# shellcheck disable=SC2086
	set -- $command
	capture "$examples_bin_path/$1" "$command" "${@:2}"
done

# The same help at other widths, to check that parsing doesn't depend on where
# the lines wrap
for columns in 50 200; do
	mkdir -p "columns-$columns"
	for subcommand in export; do
		COLUMNS="$columns" "$bin_path/aphex" "$subcommand" --help > "columns-$columns/aphex $subcommand --help.txt" < /dev/null
	done
	for subcommand in "" build; do
		# shellcheck disable=SC2086
		COLUMNS="$columns" "$bin_path/kitchen-sink" $subcommand --help > "columns-$columns/kitchen-sink${subcommand:+ $subcommand} --help.txt" < /dev/null
	done
done
