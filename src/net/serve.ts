import { createServer } from 'net'
import { MarabuPeer } from './marabupeer'
import conf from '../conf'
import { log } from '../log'
import { PeerManager } from './peermanager'

export async function run() {
  let myPublicIP: string | undefined

  const resp = await fetch(conf.IP_RETRIEVAL_SERVICE)
  myPublicIP = await resp.text()
  log.info(`Discovered self public IP: ${myPublicIP}`)

  let peerManager = new PeerManager(myPublicIP)
  await peerManager.restore()

  const server = createServer(socket => {
    const peer = new MarabuPeer(socket, peerManager)
  })

  server.listen(conf.SERVER_PORT, conf.SERVER_HOST)
  log.info(`Listening for connections on ${conf.SERVER_HOST}:${conf.SERVER_PORT}`)

  await peerManager.connectSufficiently()
}