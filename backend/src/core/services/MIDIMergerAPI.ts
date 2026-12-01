import type { FastifyRequest } from 'fastify'
import { Cryptography, FilePath, type FilePathLikeTypes, pathLikeToFilePath, spawnAsync } from 'node-lib'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import { buildDotnetSpawnCommand } from '@lib/utils/dotnet'

import { ServerError } from '../ServerResponse'

export class MIDIMergerAPI {
	/**
	 * Sequentially merges the main MIDI file with all MIDI files from the `mergeMIDIS` array, then save it on the `outputPath`.
	 * Returns an instantiated `FilePath` pointing to the output file.
	 * - - - -
	 * @param {FastifyRequest} req The request instance of a route handler.
	 * @param {FilePathLikeTypes} mainMIDI The main MIDI file.
	 * @param {FilePathLikeTypes[]} mergeMIDIS An array with paths for MIDI files to be merged.
	 * @param {FilePathLikeTypes} outputMIDI The output path of the new merged MIDI file.
	 * @returns {Promise<FilePath>}
	 */
	static async merge(req: FastifyRequest, mainMIDI: FilePathLikeTypes, mergeMIDIS: FilePathLikeTypes[], outputMIDI: FilePathLikeTypes): Promise<FilePath> {
		const execName = req.server.fs.getMIDIMergerPath()
		const main = pathLikeToFilePath(mainMIDI)
		const merge = mergeMIDIS
			.map((mid) => (mid ? pathLikeToFilePath(mid) : null))
			.filter((val) => val !== null)
			.slice(0, 2)
		const output = pathLikeToFilePath(outputMIDI)

		const rawArgs: string[] = [main.path]

		for (const m of merge) rawArgs.push(m.path)

		rawArgs.push('-o', output.path)

		const { args, command, options } = buildDotnetSpawnCommand(req, execName.fullname, rawArgs)
		const { stderr } = await spawnAsync(command, args, options)
		if (stderr) throw new ServerError('unknown_server_error')

		return output
	}

	/**
	 * Streams MIDI files in sequence, provided in the `midiFiles` array into a SHA1 hashing algorithm and returns the resulted hash in Base64 encoding.
	 * - - - -
	 * @param {FilePathLikeTypes[]} midiFiles An array with MIDI files to be hashed.
	 * @returns {Promise<string>}
	 */
	static async calculateMergedChartHash(midiFiles: FilePathLikeTypes[]): Promise<string> {
		const files = midiFiles.map((mid) => pathLikeToFilePath(mid))
		const hash = Cryptography.stream.createHash('sha1')

		async function* midiBytesConcatGenerator() {
			for (const file of files) {
				yield* file.createReadStream()
			}
		}

		await pipeline(Readable.from(midiBytesConcatGenerator()), hash)

		return hash.digest('base64')
	}
}
