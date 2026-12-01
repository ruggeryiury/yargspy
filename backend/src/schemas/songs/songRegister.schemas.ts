import z from 'zod'

import { serializedObjectId } from '../globals'
import { genericServerResponse } from '../response'

export const songRegisterBody = z.object({
	// Files
	chartFile: z.file().optional().describe("The path to the song's chart file (in CHART or MIDI format)"),
	songMetadataFile: z.file().optional().describe("The path to the song's metadata file (in INI or DTA format)"),
	updateChartFile: z.file().optional().describe('The path to the song update file. This chart will be merged with the main chart file'),
	upgradeChartFile: z.file().optional().describe('The path to the song upgrade file. This chart will be merged with the main chart file'),
})
export const songRegisterBodyNoFile = z.object({})

export const songRegisterSuccessData = genericServerResponse.extend({
	data: z.object({
		songID: serializedObjectId,
	}),
})
export type SongRegisterSuccessData = z.infer<typeof songRegisterSuccessData>
