import type { FastifyRequest } from 'fastify'
import { platform } from 'node:os'

/**
 * Builds the command and arguments required to spawn a .NET executable process and returns an object containing the command, its arguments, and the spawn options, including the environment variables, working directory, and window visibility settings.
 *
 * On Linux, the executable is launched through Wine. On other platforms,
 * the executable is launched directly. The function also configures the
 * environment variables and working directory required to execute the
 * binary from the appropriate development or packaged application path.
 * - - - -
 * @param {string} exeName The name or path of the executable to launch.
 * @param {string[]} args The command-line arguments to pass to the executable.
 */
export const buildDotnetSpawnCommand = (req: FastifyRequest, exeName: string, args: string[]) => {
	let command = ''
	const commandArgs: string[] = []

	if (platform() === 'linux') {
		command = req.server.env.FS_DOTNET || 'dotnet'
		commandArgs.push(exeName)
	} else command = exeName

	commandArgs.push(...args)

	return { command, args: commandArgs, options: { cwd: req.server.fs.getYARGReplayValidatorPath().root, windowsHide: true }, commandFull: `${command} ${commandArgs.join(' ')}` }
}
