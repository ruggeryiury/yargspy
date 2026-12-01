import Fastify, { LogController } from 'fastify'

import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { envKeys } from '@schemas'

import { ServerInit } from './core/ServerInit'
import { ServerLog } from './core/ServerLog'
import { ServerRoutes } from './core/ServerRoutes'

const app = Fastify({ logController: new LogController({ disableRequestLogging: true }), trustProxy: process.env.PROXY === 'true' }).withTypeProvider<ZodTypeProvider>()

await ServerInit.init(app)
await ServerRoutes.init(app)

const isDev = app.isDev()
ServerLog.logCascade(['YARGSpy v1.0.0', isDev ? `${ServerLog.chalk.bgYellow(ServerLog.chalk.black(' DEVELOPMENT MODE '))}` : '', ''])

try {
	await app.ready()
	await app.listen({ port: app.env.PORT, host: app.env.HOST ?? (app.isDev() ? '0.0.0.0' : 'localhost') })

	ServerLog.logCascade(['Server listening at:', ServerLog.chalk.bgBlue(ServerLog.chalk.black(` ${ServerLog.getNetInterfacePort(app)} `)), ''])

	let i = 0
	for (const key of envKeys) {
		if (key.length > i) i = key.length
	}
	i += 5
	ServerLog.logCascade(['Server environment variables:'])

	for (const envKey of envKeys) {
		const value = app.env[envKey]
		const isSettledInEnv = value !== undefined

		switch (envKey) {
			case 'NODE_ENV':
				ServerLog.log(ServerLog.chalk.italic(ServerLog.chalk.gray('\nServer:')))
				break
			case 'CLIENT_URL':
				ServerLog.log(ServerLog.chalk.italic(ServerLog.chalk.gray('\nClient:')))
				break
			case 'FS_SERVER_ROOT':
				ServerLog.log(ServerLog.chalk.italic(ServerLog.chalk.gray('\nFile System:')))
				break
			case 'PROXY':
				ServerLog.log(ServerLog.chalk.italic(ServerLog.chalk.gray('\nConnection:')))
				break
			case 'SMTP_HOST':
				ServerLog.log(ServerLog.chalk.italic(ServerLog.chalk.gray('\nMailing Service:')))
				break
			case 'DISABLE_TOKEN_EXPIRATION':
				ServerLog.log(ServerLog.chalk.italic(ServerLog.chalk.gray('\nModifiers:')))
				break
		}
		if (!isSettledInEnv) {
			ServerLog.write(`${ServerLog.chalk.gray(envKey)}${' '.repeat(i - envKey.length)}| `)
			ServerLog.log(ServerLog.chalk.gray(value))
			continue
		}
		ServerLog.write(`${envKey}${' '.repeat(i - envKey.length)}| `)
		ServerLog.logPrimitive(value)
		ServerLog.log()
	}

	// const [usersCount, songsCount, scoresCount] = await Promise.all([app.db.users.countDocuments(), app.db.songs.countDocuments(), app.db.scores.countDocuments()])
	// ServerLog.log('\nServer status:')
	// ServerLog.log(`${usersCount} User${usersCount === 1 ? '' : 's'}`)
	// ServerLog.log(`${songsCount} Song${songsCount === 1 ? '' : 's'}`)
	// ServerLog.log(`${scoresCount} Score${scoresCount === 1 ? '' : 's'}\n`)
} catch (err) {
	console.error(err)
	process.exit(1)
}
