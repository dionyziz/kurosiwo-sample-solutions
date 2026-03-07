import * as z from 'zod'

const ErrorSchema = z.enum([
  'INTERNAL_ERROR',
  'INVALID_FORMAT',
  'UNKNOWN_OBJECT',
  'UNFINDABLE_OBJECT',
  'INVALID_HANDSHAKE',
  'INVALID_TX_OUTPOINT',
  'INVALID_TX_SIGNATURE',
  'INVALID_TX_CONSERVATION',
  'INVALID_BLOCK_COINBASE',
  'INVALID_BLOCK_TIMESTAMP',
  'INVALID_BLOCK_POW',
  'INVALID_GENESIS'
])
export const ErrorMessageSchema = z.strictObject({
  type: z.literal('error'),
  name: ErrorSchema,
  description: z.string()
})
export type ErrorMessage = z.infer<typeof ErrorMessageSchema>
export type MarabuError = z.infer<typeof ErrorSchema>
export const HelloMessageSchema = z.strictObject({
  type: z.literal('hello'),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  agent: z.string().optional()
})
export type HelloMessage = z.infer<typeof HelloMessageSchema>

export const GetPeersMessageSchema = z.strictObject({
  type: z.literal('getpeers')
})
export type GetPeersMessage = z.infer<typeof GetPeersMessageSchema>

export const PeersMessageSchema = z.strictObject({
  type: z.literal('peers'),
  peers: z.array(z.string())
})
export type PeersMessage = z.infer<typeof PeersMessageSchema>

const MessageSchemas = [
  ErrorMessageSchema,
  HelloMessageSchema,
  GetPeersMessageSchema,
  PeersMessageSchema
] as const

export const MessageSchema = z.discriminatedUnion('type', MessageSchemas)
export type Message = z.infer<typeof MessageSchema>