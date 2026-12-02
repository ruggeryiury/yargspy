import fp from 'fastify-plugin'
import { ObjectId } from 'mongodb'
import { FilePath, parseReadableBytesSize } from 'node-lib'
import { pipeline } from 'node:stream/promises'
import z from 'zod'

import { createNewSongEntry } from '@lib/utils/createNewSongEntry'
import { genericServerResponse, songRegisterBody } from '@schemas'

import { YARGSPY } from '../../constants'
import { userBearerAuth } from '../../core/Auth'
import type { SongModel } from '../../core/Database'
import { FileIntegrity } from '../../core/FileIntegrity'
import { FileSystem } from '../../core/FileSystem'
import { ServerError, success } from '../../core/ServerResponse'
import { Swagger } from '../../core/Swagger'
import { MIDIMergerAPI } from '../../core/services/MIDIMergerAPI'
import { YARGReplayValidatorAPI } from '../../core/services/YARGReplayValidatorAPI'

const songRegisterSuccessData = genericServerResponse.extend({ data: z.object({ songID: z.instanceof(ObjectId) }) })

export const songRegister = fp(async (fastify) => {
	fastify.post(
		'/v1/songs/register',
		{
			schema: {
				tags: ['Songs'],
				summary: 'Registers a song chart and metadata to the database',
				description: '_This route needs administrator rights to access it._<br />This route uses `FormData` as request body: Up to 4 attached files, no fields.',
				consumes: ['multipart/form-data'],
				response: {
					200: Swagger.replySchema('ok', songRegisterSuccessData.shape.data).describe('Default response'),
					403: Swagger.replySchema('forbidden').describe('User banned for the server, or with no administrator rights'),
					413: Swagger.replySchema('payload_too_large').describe('All files size surpassing the 2MB size limit of the route'),
					422: Swagger.replySchema('unprocessable_entity').describe('Song missing its chart/metadata file(s) to be processed, invalid signature of provided files'),
					501: Swagger.replySchema('not_implemented').describe('Trying to upload a song with chart updates. Chart merging is still not implemented on the server'),
				},
				body: songRegisterBody.nullable(),
				security: [
					{
						bearerAuth: [],
					},
				],
			},
			preHandler: fastify.auth([userBearerAuth({ admin: true })]),
		},
		async (req, reply) => {
			const incomingStreams: Promise<void>[] = []
			const rawFields: Record<string, unknown> = {}

			let chartPath: FilePath | undefined, songMetadataPath: FilePath | undefined, updateChartPath: FilePath | undefined, upgradeChartPath: FilePath | undefined
			let songEntry: SongModel | null = null

			const { chartTemp, deleteAllTempFiles, dtaTemp, iniTemp, mergedMidiTemp, midiTemp, updateTemp, upgradeTemp } = await FileSystem.genFileRegisterTempPaths(req)

			try {
				const parts = req.parts({ limits: { fileSize: parseReadableBytesSize('3MB'), files: 4, fields: 0, parts: 4 } })

				for await (const part of parts) {
					if (part.type === 'field') {
						rawFields[part.fieldname] = part.value
						continue
					}

					const ext = part.filename.toLowerCase().split('.').at(-1)

					switch (part.fieldname) {
						case 'chartFile':
							if (ext === 'mid' || ext === 'midi') chartPath = midiTemp
							else if (ext === 'chart') chartPath = chartTemp
							if (chartPath) incomingStreams.push(pipeline(part.file, chartPath.createWriteStreamSync()))
							break
						case 'songMetadataFile':
							if (ext === 'dta') songMetadataPath = dtaTemp
							else if (ext === 'ini') songMetadataPath = iniTemp

							if (songMetadataPath) incomingStreams.push(pipeline(part.file, songMetadataPath.createWriteStreamSync()))
							break
						case 'updateChartFile':
							if (ext === 'mid' || ext === 'midi') updateChartPath = updateTemp
							if (updateChartPath) incomingStreams.push(pipeline(part.file, updateChartPath.createWriteStreamSync()))
							break
						case 'upgradeChartFile':
							if (ext === 'mid' || ext === 'midi') upgradeChartPath = upgradeTemp
							if (upgradeChartPath) incomingStreams.push(pipeline(part.file, upgradeChartPath.createWriteStreamSync()))
							break
					}
					if (part.file.truncated) {
						void deleteAllTempFiles()
						throw new ServerError('err_score_register_payload_too_large')
					}
				}

				await Promise.all(incomingStreams)

				// Since there's no schema validator for files on a FormData, the chart file path and
				// the song metadata file path are strictly required in this route, so these are the one of
				// the first things to check.
				if (!chartPath || !songMetadataPath) throw new ServerError('err_register_songdata_required')

				let chartHash: string
				if (updateChartPath || upgradeChartPath) {
					const midiFiles: FilePath[] = []
					if (updateChartPath) midiFiles.push(updateChartPath)
					if (upgradeChartPath) midiFiles.push(upgradeChartPath)

					chartHash = await MIDIMergerAPI.calculateMergedChartHash([chartPath, ...midiFiles])

					const oldChartPath = chartPath
					chartPath = await MIDIMergerAPI.merge(req, chartPath, midiFiles, mergedMidiTemp)

					if (oldChartPath.exists) void oldChartPath.delete()

					for (const oldFile of midiFiles) {
						if (oldFile.exists) void oldFile.delete()
					}
				} else chartHash = await MIDIMergerAPI.calculateMergedChartHash([chartPath])

				// Check for duplicated song registry request
				const hasSongEntry = (await fastify.dbFuncs.songs.findByChartFileHash(chartHash)) !== null
				if (hasSongEntry) throw new ServerError('err_register_duplicated_song')

				// Checks the integrity of all the provided MIDI/CHART files.
				// This function automatically throws a 422 UNPROCESSABLE ENTITY if failed
				await FileIntegrity.checkChartFiles([midiTemp, mergedMidiTemp, updateTemp, upgradeTemp], chartTemp)

				const songEntryResults = await createNewSongEntry(req, chartPath, chartHash, songMetadataPath)

				songEntry = songEntryResults.song
				const songData = await YARGReplayValidatorAPI.getSongDataFromChartFile(req, chartPath, songEntry, songEntryResults.eighthNoteHopo, songEntryResults.hopoFreq)

				const { HopoFrequency, ChartData } = songData
				if (HopoFrequency && songEntry.hopoFrequency === undefined && HopoFrequency >= 0) songEntry.hopoFrequency = HopoFrequency

				if (ChartData) {
					const instrKeys = Object.keys(ChartData.NoteCount).map((val) => z.coerce.number().int().parse(val)) as (typeof YARGSPY.Instrument)[keyof typeof YARGSPY.Instrument][]

					for (const instrKey of instrKeys) {
						const diffKeys = Object.keys(ChartData.NoteCount[instrKey]).map((val) => z.coerce.number().int().parse(val)) as (typeof YARGSPY.Difficulty)[keyof typeof YARGSPY.Difficulty][]

						for (const diffKey of diffKeys) {
							const [notes, notes5LK] = ChartData.NoteCount[instrKey][diffKey] as [number, number?]
							songEntry.availableInstruments.push({
								instrument: instrKey,
								difficulty: diffKey,
								notes,
								notes5LK,
								starPowerPhrases: ChartData.StarPowerCount[instrKey][diffKey],
							})
						}
					}
				}

				if (fastify.env.DISABLE_AWS) {
					const newChart = await chartPath.copy(fastify.fs.getChartFile(songEntry))
					if (chartPath.exists) void chartPath.delete()
					chartPath = newChart
				} else {
					// TO-DO: Implement AWS file hosting logic
					throw new ServerError({ code: 'err_not_implemented', messageValues: { feature: 'AWS for file hosting' } })
				}

				if (songMetadataPath?.exists) void songMetadataPath.delete()
				await fastify.db.songs.insertOne(songEntry)

				// Create log
				await fastify.db.adminLogs.insertOne({
					_id: new fastify.mongo.ObjectId(),
					admin: new fastify.mongo.ObjectId(req.user.sub),
					action: YARGSPY.AdminLogAction.SongAdd,
					item: songEntryResults.song._id,
					createdAt: new Date(),
				})

				void deleteAllTempFiles()
				return success<z.infer<typeof songRegisterSuccessData.shape.data>>(req, reply, { code: 'created', data: { songID: songEntryResults.song._id } })
			} catch (err) {
				void deleteAllTempFiles()
				throw err
			}
		},
	)
})
