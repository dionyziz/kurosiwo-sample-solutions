import type { Peer } from './peer'
import { MarabuPeer } from './marabupeer'
import { log } from '../log'
import conf from '../conf'
import { type addr, isPrivateAddr, parseAddr } from './util'
import net from 'net'

// TODO:
// 2. Connect as client
// 3. Persist peers
export class PeerManager {
  // connections contains all peers which I am currently connected to,
  // or those I am attempting a connection to
  connections: Set<Peer> = new Set<Peer>()
  knownPeerAddrs = new Set<addr>()
  myPublicHost: string

  constructor(myPublicHost: string) {
    this.myPublicHost = myPublicHost
  }
  getKnownPeerAddrs(): string[] {
    const addrs = Array.from(this.knownPeerAddrs.values())
    addrs.unshift([this.myPublicHost, conf.SERVER_PORT])

    const peers: string[] = []

    for (let addr in addrs) {
      peers.push(`${addr[0]}:${addr[1]}`)
    }

    return peers
  }
  async addKnownPeers(peerAddrs: string[]) {
    const sanitizedAddrs = new Set<addr>()

    for (let peerAddr in peerAddrs) {
      let addr: addr

      log.debug(`Validating peer address ${peerAddr}`)
      try {
        addr = await parseAddr(peerAddr)
      }
      catch (e: any) {
        log.warn(`Rejecting invalid peer address "${peerAddr}": ${e.message}`)
        continue
      }
      if (await isPrivateAddr(peerAddr)) {
        log.warn(`Rejecting private peer address "${peerAddr}"`)
        continue
      }
      if (this.knownPeerAddrs.has(addr)) {
        log.debug(`Peer is already known`)
        continue
      }
      log.info(`Discovered new peer ${peerAddr}`)
      sanitizedAddrs.add(addr)
    }
    this.knownPeerAddrs = this.knownPeerAddrs.union(sanitizedAddrs)
  }
  addConnection(peer: Peer) {
    this.connections.add(peer)
  }
  removeConnection(peer: Peer) {
    this.connections.delete(peer)
  }
  connectSufficiently() {
    const connectedAddrs = new Set<addr>()

    for (let connection of this.connections) {
      if (connection.socket.remoteAddress === undefined
        || connection.socket.remotePort === undefined) {
        continue
      }
      connectedAddrs.add([connection.socket.remoteAddress, connection.socket.remotePort])
    }
    const candidateAddrs = Array.from(this.knownPeerAddrs.difference(connectedAddrs))
    while (this.connections.size < conf.TARGET_NUM_CONNECTIONS) {
      const index = Math.floor(Math.random() * candidateAddrs.length)
      const candidateAddr = candidateAddrs[index]!
      candidateAddrs.splice(index, 1)
      this.connect(candidateAddr)
    }
  }
  connect(addr: addr) {
    const [host, port] = addr
    const client = new net.Socket()

    const peer = new MarabuPeer(client, this)

    client.connect(port, host)
  }
}