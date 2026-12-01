import fp from 'fastify-plugin'
import { ObjectId } from 'mongodb'
import { FilePath, parseReadableBytesSize } from 'node-lib'
import { pipeline } from 'node:stream/promises'
import z from 'zod'

import { createNewSongEntry } from '@lib/utils/createNewSongEntry'
import { genericServerResponse } from '@schemas'

import { YARGSPY } from '../../constants'
import { userBearerAuth } from '../../core/Auth'
import type { ScoreModel, SongModel } from '../../core/Database'
import { FileIntegrity } from '../../core/FileIntegrity'
import { FileSystem } from '../../core/FileSystem'
import { ServerError, success } from '../../core/ServerResponse'
import { Swagger } from '../../core/Swagger'
import { MIDIMergerAPI } from '../../core/services/MIDIMergerAPI'
import { YARGReplayValidatorAPI } from '../../core/services/YARGReplayValidatorAPI'
import { scoreRegisterBody, scoreRegisterBodyNoFile } from '../../schemas/scores/scoreRegister.schemas'

const scoreRegisterSuccessData = genericServerResponse.extend({
	data: z.object({
		bandScoreID: z.instanceof(ObjectId),
		playerScoreIDs: z.array(z.instanceof(ObjectId)),
		songID: z.instanceof(ObjectId),
	}),
})

export const scoreRegister = fp(async (fastify) => {
	fastify.post(
		'/v1/scores/register',
		{
			schema: {
				tags: ['Scores'],
				summary: 'Register a REPLAY file as score to the database. Might register its song files as well',
				response: {
					201: Swagger.replySchema('created', scoreRegisterSuccessData.shape.data).describe('Default response'),
					400: Swagger.replySchema('bad_request').describe('Bad request body fields naming, provided CHART/MIDI file does not match REPLAY chart file hash'),
					403: Swagger.replySchema('forbidden').describe('User banned for the server'),
					409: Swagger.replySchema('conflict').describe('Provided score is already registered on the database'),
					413: Swagger.replySchema('payload_too_large').describe('All files size surpassing the 16MB size limit of the route'),
					422: Swagger.replySchema('unprocessable_entity').describe('REPLAY register requires song chart and metadata files, invalid REPLAY, CHART/MIDI and/or INI/DTA file signature'),
					501: Swagger.replySchema('not_implemented').describe('Trying to upload scores of songs with songs_updates/songs_upgrades'),
				},
				consumes: ['multipart/form-data'],
				body: scoreRegisterBody.nullable(),
				security: [
					{
						bearerAuth: [],
					},
				],
			},
			preHandler: fastify.auth([userBearerAuth()]),
		},
		async (req, reply) => {
			const playerScores: ScoreModel[] = []
			const incomingStreams: Promise<void>[] = []
			const rawFields: Record<string, unknown> = {}

			let replayFilePath: FilePath | undefined, chartPath: FilePath | undefined, songMetadataPath: FilePath | undefined, updateChartPath: FilePath | undefined, upgradeChartPath: FilePath | undefined

			let songEntry: SongModel | null = null,
				eighthNoteHopo: boolean | undefined,
				hopoFreq: number | undefined,
				isMergedChart = false

			const { chartTemp, deleteAllTempFiles, dtaTemp, iniTemp, mergedMidiTemp, midiTemp, replayTemp, updateTemp, upgradeTemp } = await FileSystem.genFileRegisterTempPaths(req)

			// Handle streams for upcoming files.
			try {
				const parts = req.parts({ limits: { files: 5, fileSize: parseReadableBytesSize('1.5MB'), fields: 1, parts: 6 } })

				for await (const part of parts) {
					if (part.type === 'field') {
						rawFields[part.fieldname] = part.value
						continue
					}

					const ext = part.filename.toLowerCase().split('.').at(-1)

					switch (part.fieldname) {
						case 'replayFile':
						default:
							replayFilePath = replayTemp
							incomingStreams.push(pipeline(part.file, replayFilePath.createWriteStreamSync()))
							break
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
						await deleteAllTempFiles()
						throw new ServerError('err_score_register_payload_too_large')
					}
				}

				await Promise.all(incomingStreams)

				// Since there's no schema validator for files on a FormData, the replay file
				// is strictly required in this route, so this is one of the first things to check.
				if (!replayFilePath) throw new ServerError('err_register_songdata_required')

				// Validate provided fields
				const { reqType } = scoreRegisterBodyNoFile.parse(rawFields)
				const replayFileHash = await replayFilePath.generateHash('sha256')

				// Check for duplicated score registry request
				const scoreEntry = await fastify.dbFuncs.scores.findByReplayFileHash(replayFileHash)
				if (scoreEntry) throw new ServerError('err_register_duplicated_score')

				// Checks the integrity of the provided REPLAY file.
				// This function automatically throws a 422 UNPROCESSABLE ENTITY if failed
				await FileIntegrity.checkReplayFile(replayFilePath)

				// This is the actual hash of the chart file.
				const chartHash = await YARGReplayValidatorAPI.getSongHashFromReplayFile(req, replayFilePath)

				// Time to check and merge MIDI if the provided song has MIDI updates/upgrades
				if (reqType === 'complete' && chartPath && (updateChartPath || upgradeChartPath)) {
					const midiFiles: FilePath[] = []
					if (updateChartPath) midiFiles.push(updateChartPath)
					if (upgradeChartPath) midiFiles.push(upgradeChartPath)

					const mergedChartHash = await MIDIMergerAPI.calculateMergedChartHash([chartPath, ...midiFiles])

					// The REPLAY hash is validated way before here
					if (mergedChartHash !== chartHash) throw new ServerError('err_register_unmatched_chart_with_replay')

					const oldChartPath = chartPath
					chartPath = await MIDIMergerAPI.merge(req, chartPath, midiFiles, mergedMidiTemp)

					if (oldChartPath.exists) oldChartPath.delete()

					for (const oldFile of midiFiles) {
						if (oldFile.exists) await oldFile.delete()
					}

					// This flags that the operation has merged MIDIs. This tells
					// for the operation not compare hashes again (since it'll be wrong).
					isMergedChart = true
				}

				// Even though the request body itself dictates the contents of the request by
				// the "reqType" value, we must not trust completely. The following code detects
				// if the song from the score is actually registered in the database. If not,
				// the server requests the files needed to register along with the score itself.
				songEntry = await fastify.dbFuncs.songs.findByChartFileHash(chartHash)
				const readMode: 'replayOnly' | 'complete' = songEntry ? 'replayOnly' : 'complete'
				if (reqType === 'replayOnly' && readMode === 'complete') throw new ServerError('err_register_songdata_required')

				// Checks the integrity of all the provided MIDI/CHART files.
				// This function automatically throws a 422 UNPROCESSABLE ENTITY if failed
				await FileIntegrity.checkChartFiles([midiTemp, mergedMidiTemp, updateTemp, upgradeTemp], chartTemp)

				if (readMode === 'replayOnly' && songEntry) {
					if (fastify.env.DISABLE_AWS) {
						chartPath = fastify.fs.getChartFile(songEntry)
					} else {
						// TO-DO: Implement AWS file hosting logic
						throw new ServerError({ code: 'err_not_implemented', messageValues: { feature: 'AWS for file hosting' } })
					}
				} else {
					// If song isn't in database already...
					// Narrowing down: For this path, chart and song data are required and must return an
					// error if not provided.
					if (!chartPath || !songMetadataPath) throw new ServerError('err_register_songdata_required')

					if (!isMergedChart) {
						const midiFileHash = await chartPath.generateHash('sha1')
						if (chartHash !== midiFileHash) throw new ServerError('err_register_unmatched_chart_with_replay')
					}

					const songEntryResults = await createNewSongEntry(req, chartPath, chartHash, songMetadataPath)
					songEntry = songEntryResults.song
					eighthNoteHopo = songEntryResults.eighthNoteHopo
					hopoFreq = songEntryResults.hopoFreq
				}

				const replayData = await YARGReplayValidatorAPI.getReplayData(req, readMode, replayFilePath, chartPath, songEntry, eighthNoteHopo, hopoFreq)
				const now = new Date()

				if (!replayData.ReplayInfo.BandScore) throw new ServerError('err_register_band_score_zeroed')

				if (readMode === 'complete') {
					const { HopoFrequency, ChartData } = replayData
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
						if (chartPath.exists) await chartPath.delete()
						chartPath = newChart
					} else {
						// TO-DO: Implement AWS file hosting logic
						throw new ServerError({ code: 'err_not_implemented', messageValues: { feature: 'AWS for file hosting' } })
					}

					if (songMetadataPath?.exists) await songMetadataPath.delete()
					await fastify.db.songs.insertOne(songEntry)
				}

				// Hardcoded: change on each stable update
				const currentGameVersion = YARGSPY.GameVersion.v0_15

				const bandScoreID: ObjectId = new fastify.mongo.ObjectId()
				const playerScoreIDs: ObjectId[] = []
				const bandScore: ScoreModel = {
					_id: bandScoreID,
					song: songEntry._id,
					uploader: new fastify.mongo.ObjectId(req.user.sub),
					replayPath: replayFilePath.name,
					replayFileHash,
					version: currentGameVersion,
					songSpeed: replayData.ReplayInfo.SongSpeed,
					instrument: YARGSPY.Instrument.Band,
					score: replayData.ReplayInfo.BandScore,
					stars: replayData.ReplayInfo.BandStars,
					hidden: false,
					childrenScores: [],
					createdAt: now,
				}

				let bandScoreValid = true
				let validPlayers = 0
				let i = 0

				// Create player scores for each player (save)
				const childrenScores: ObjectId[] = []
				const bandModifiers: (typeof YARGSPY.Modifier)[keyof typeof YARGSPY.Modifier][] = []

				for (const player of replayData.ReplayData) {
					const playerData = player.Stats
					const playerStats = replayData.ReplayInfo.Stats[i++]
					if (playerData.TotalScore === 0) continue // Don't save "non-players"

					const engine = player.Engine as (typeof YARGSPY.Engine)[keyof typeof YARGSPY.Engine] | -1
					const playerProfile = player.Profile

					if (engine === -1 || playerProfile.IsBot || playerStats.IsReplayPlayer) {
						// TODO: can we return additional info with player rejection reason?
						bandScoreValid = false
						continue
					}

					const playerInstrument = Number(playerProfile.CurrentInstrument) as (typeof YARGSPY.Instrument)[keyof typeof YARGSPY.Instrument]
					let playerModifiers: ScoreModel['modifiers'] | undefined
					if (playerProfile.CurrentModifiers !== 0) {
						const modifiers: ScoreModel['modifiers'] = []
						// eslint-disable-next-line @typescript-eslint/no-unused-vars
						for (const [_, index] of Object.entries(YARGSPY.Modifier)) {
							if ((playerProfile.CurrentModifiers >> index) % 2) modifiers.push(index)
						}

						playerModifiers = modifiers
					}

					const playerScoreID = new fastify.mongo.ObjectId()
					playerScoreIDs.push(playerScoreID)

					const playerScore: ScoreModel = {
						_id: playerScoreID,
						song: songEntry._id,
						uploader: new fastify.mongo.ObjectId(req.user.sub),
						replayPath: replayFilePath.name,
						replayFileHash: replayFileHash,
						version: currentGameVersion,
						songSpeed: replayData.ReplayInfo.SongSpeed,
						instrument: playerInstrument,
						gamemode: playerProfile.GameMode as (typeof YARGSPY.GameMode)[keyof typeof YARGSPY.GameMode],
						difficulty: playerProfile.CurrentDifficulty as (typeof YARGSPY.Difficulty)[keyof typeof YARGSPY.Difficulty],
						engine,
						modifiers: playerModifiers,
						profileName: playerProfile.Name,
						score: playerData.TotalScore,
						stars: playerData.Stars,
						notesHit: playerData.NotesHit,
						maxCombo: playerData.MaxCombo,
						starPowerPhrasesHit: playerData.StarPowerPhrasesHit,
						starPowerActivationCount: playerData.StarPowerActivationCount,
						//averageMultiplier: playerStats.AverageMultiplier,
						soloBonuses: playerData.SoloBonuses,
						//numPauses: playerStats.numPauses,
						percent: playerData.Percent,
						childrenScores: [],
						createdAt: now,
						hidden: false,
					}

					// Overstrum if 5/6-fret, overhit if drums/keys, neither if vocals
					if (playerData.Overstrums !== undefined) playerScore.overhits = playerData.Overstrums
					else if (playerData.Overhits !== undefined) playerScore.overhits = playerData.Overhits

					// These two values are 5/6-fret only
					if (playerData.GhostInputs !== undefined) playerScore.ghostInputs = playerData.GhostInputs
					if (playerData.SustainScore !== undefined) playerScore.sustainScore = playerData.SustainScore

					// These values are drums only
					if (playerData.GhostsHit !== undefined) playerScore.ghostNotesHit = playerData.GhostsHit
					if (playerData.AccentsHit !== undefined) playerScore.accentNotesHit = playerData.AccentsHit

					playerScores.push(playerScore)
					await fastify.db.scores.insertOne(playerScore)

					childrenScores.push(playerScore._id)

					// Add modifiers to band score if there are any
					// (making sure there are no repeats if multiple players used the same modifier)
					// TODO: test with multiple players
					if (bandScoreValid && playerModifiers && playerModifiers.length > 0) {
						for (const playerModifier of playerModifiers) {
							if (!bandModifiers.find((mod) => mod === playerModifier)) bandModifiers.push(playerModifier)
						}
					}

					validPlayers++

					if (validPlayers === 0) throw new ServerError('err_replay_no_valid_players')

					bandScore.childrenScores = childrenScores
					bandScore.modifiers = bandModifiers

					// Move replay file
					if (fastify.env.DISABLE_AWS) {
						await replayFilePath.copy(fastify.fs.filesDir().gotoFile(`replay/${replayFilePath.fullname}`))
						await replayFilePath.delete()
					} else {
						// TO-DO: Implement AWS file hosting logic
						throw new ServerError({ code: 'err_not_implemented', messageValues: { feature: 'AWS for file hosting' } })
					}

					// Save band score (if valid)
					if (bandScoreValid) await fastify.db.scores.insertOne(bandScore)

					await deleteAllTempFiles()

					return success<z.infer<typeof scoreRegisterSuccessData.shape.data>>(req, reply, { code: 'created', data: { bandScoreID, playerScoreIDs, songID: songEntry._id } })
				}
			} catch (err) {
				await deleteAllTempFiles()
				throw err
			}
		},
	)
})
