import z from 'zod'

import { serializedObjectId } from '../globals'
import { genericServerResponse } from '../response'

export const scoreRegisterBody = z.object({
	// Files
	replayFile: z.file().describe('The path to the REPLAY file to be validated and registered'),
	chartFile: z.file().optional().describe("The path to the song's chart file (in CHART or MIDI format)"),
	songMetadataFile: z.file().optional().describe("The path to the song's metadata file (in INI or DTA format)"),
	updateChartFile: z.file().optional().describe('The path to the song update file. This chart will be merged with the main chart file'),
	upgradeChartFile: z.file().optional().describe('The path to the song upgrade file. This chart will be merged with the main chart file'),

	// Fields
	reqType: z.enum(['replayOnly', 'complete']),
})
export const scoreRegisterBodyNoFile = scoreRegisterBody.pick({ reqType: true })
export type ScoreRegisterBodyNoFile = z.infer<typeof scoreRegisterBodyNoFile>

export const scoreRegisterSuccessData = genericServerResponse.extend({
	data: z.object({
		bandScoreID: serializedObjectId,
		playerScoreIDs: z.array(serializedObjectId),
		songID: serializedObjectId,
	}),
})
export type scoreRegisterSuccessData = z.infer<typeof scoreRegisterSuccessData>
