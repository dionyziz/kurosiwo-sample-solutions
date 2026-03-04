import * as z from 'zod'

const ConfigSchema = z.object({
  SERVER_HOST: z.string().default('0.0.0.0'),
  SERVER_PORT: z.coerce.number().default(18018),
  AGENT_NAME: z.string().trim().max(128).default('Kuro Siwo'),
  AGENT_VERSION: z.string().default('1.0.0'),
  AGENT_AUTHOR: z.string().default('Dionysis Zindros <dionyziz@commonprefix.com>'),

  IP_RETRIEVAL_SERVICE: z.url({ protocol: /^https$/ }).default('https://ifconfig.me/ip'),
  TARGET_NUM_CONNECTIONS: z.coerce.number().default(8)
})

export default ConfigSchema.parse(process.env)