import { log } from './log'
import conf from './conf'
import chalk from 'chalk'
import { run } from './net/serve'
import * as semver from 'semver'

log.info(`🌊 ${chalk.blue(`${conf.AGENT_NAME} ${conf.AGENT_VERSION}`)}`)
log.info(`${conf.AGENT_AUTHOR}`)

if (!semver.satisfies(Bun.version, '>=1.3.10')) {
  throw new Error(`Stage 3 decorators require Bun >=1.3.10, got ${Bun.version}`)
}

run()