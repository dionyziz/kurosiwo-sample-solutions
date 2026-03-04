import { log } from './log'
import conf from './conf'
import chalk from 'chalk'
import { run } from './net/serve'

log.info(`🌊 ${chalk.blue(`${conf.AGENT_NAME} ${conf.AGENT_VERSION}`)}`)
log.info(`${conf.AGENT_AUTHOR}`)

run()