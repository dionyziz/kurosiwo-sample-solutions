import { createServer } from 'net'
import { Peer } from './peer'
import { conf } from './conf'
import { log } from './log'

export async function run() {
  const resp = await fetch(conf.IP_RETRIEVAL_SERVICE)
  let myPublicIP: string | undefined

  async function discoverIP() {
    myPublicIP = await resp.text()
    log.info(`Discovered self public IP: ${myPublicIP}`)
  }
  discoverIP() // deferred

  const server = createServer(socket => {
    const peer = new Peer(socket)
  })

  server.listen(conf.SERVER_PORT, conf.SERVER_HOST)
  log.info(`Listening for connections on ${conf.SERVER_HOST}:${conf.SERVER_PORT}`)
}