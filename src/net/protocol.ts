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

const HashSchema = z.hex().lowercase().length(64)
const SigSchema = z.hex().lowercase().length(128)
const PubKeySchema = z.hex().lowercase().length(64)

const MarabuTxObjectSchema = z.strictObject({
  type: z.literal('transaction'),
  height: z.int().nonnegative().optional(),
  inputs: z.array(z.strictObject({
    outpoint: z.strictObject({
      txid: HashSchema,
      index: z.int().nonnegative()
    }),
    sig: SigSchema.nullable()
  })).optional(),
  outputs: z.array(z.strictObject({
    pubkey: PubKeySchema,
    value: z.int().nonnegative()
  }))
})
export type MarabuTxObject = z.infer<typeof MarabuTxObjectSchema>

const PrintableSchema = z.string().regex(/^[ -~]+$/).max(128).optional()

const MarabuBlockObjectSchema = z.object({
  type: z.literal('block'),
  txids: z.array(HashSchema),
  nonce: z.hex().max(64),
  previd: HashSchema.nullable(),
  created: z.int().nonnegative(),
  T: HashSchema,
  miner: PrintableSchema.optional(),
  note: PrintableSchema.optional(),
  studentids: z.array(PrintableSchema).max(10).optional()
})
export type MarabuBlockObject = z.infer<typeof MarabuBlockObjectSchema>

const MarabuObjectSchemas = [
  MarabuTxObjectSchema,
  MarabuBlockObjectSchema
] as const

export const MarabuObjectSchema = z.discriminatedUnion('type', MarabuObjectSchemas)
export type MarabuObject = z.infer<typeof MarabuObjectSchema>

export const IHaveObjectSchema = z.strictObject({
  type: z.literal('ihaveobject'),
  objectid: HashSchema
})
export type IHaveObjectMessage = z.infer<typeof IHaveObjectSchema>

export const GetObjectSchema = z.strictObject({
  type: z.literal('getobject'),
  objectid: HashSchema
})
export type GetObjectMessage = z.infer<typeof GetObjectSchema>

export const ObjectSchema = z.strictObject({
  type: z.literal('object'),
  object: MarabuObjectSchema
})
export type ObjectMessage = z.infer<typeof ObjectSchema>

const MessageSchemas = [
  HelloMessageSchema,
  GetPeersMessageSchema,
  PeersMessageSchema,
  IHaveObjectSchema,
  GetObjectSchema,
  ObjectSchema,
  ErrorMessageSchema
] as const

export const MessageSchema = z.discriminatedUnion('type', MessageSchemas)
export type Message = z.infer<typeof MessageSchema>