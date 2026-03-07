import type { Peer } from './peer'
import { MarabuPeer } from './marabupeer'
import { log } from '../log'
import conf from '../conf'
import { type addr, isPrivateAddr, parseAddr } from './util'
import net from 'net'
import * as fs from 'fs'
import canonicalize from 'canonicalize'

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

    for (let addr of addrs) {
      peers.push(`${addr[0]}:${addr[1]}`)
    }

    return peers
  }
  async addKnownPeers(peerAddrs: string[]) {
    const sanitizedAddrs = new Set<addr>()

    for (let peerAddr of peerAddrs) {
      let addr: addr

      log.debug(`Validating peer address ${peerAddr}`)
      try {
        addr = await parseAddr(peerAddr)
      }
      catch (e: any) {
        log.warn(`Rejecting invalid peer address "${peerAddr}": ${e.message}`)
        continue
      }
      try {
        if (await isPrivateAddr(addr[0])) {
          log.warn(`Rejecting private peer address "${addr[0]}"`)
          continue
        }
      }
      catch (e) {
        log.warn(`Rejecting unresolvable address "${addr[0]}"`)
      }
      if (this.knownPeerAddrs.has(addr)) {
        log.debug(`Peer is already known`)
        continue
      }
      log.info(`Discovered new peer ${peerAddr}`)
      sanitizedAddrs.add(addr)
    }
    let numPeersBefore = this.knownPeerAddrs.size
    this.knownPeerAddrs = this.knownPeerAddrs.union(sanitizedAddrs)
    let numPeersAfter = this.knownPeerAddrs.size

    if (numPeersAfter > numPeersBefore) {
      this.save()
    }
    this.connectSufficiently()
  }
  addConnection(peer: Peer) {
    this.connections.add(peer)
  }
  removeConnection(peer: Peer) {
    this.connections.delete(peer)
    this.connectSufficiently()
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
      log.debug(`We have ${this.connections.size} active connections, trying to increase our neighbours`)
      if (candidateAddrs.length === 0) {
        log.info(`Not enough known peers to connect to. Already connected to all ${connectedAddrs.size} peers.`)
        return
      }
      const index = Math.floor(Math.random() * candidateAddrs.length)
      const candidateAddr = candidateAddrs[index]
      if (candidateAddr === undefined) {
        throw new Error(`Expected to find missing candidate address at index ${index}`)
      }
      candidateAddrs.splice(index, 1)
      this.connect(candidateAddr)
    }
  }
  connect(addr: addr) {
    const [host, port] = addr
    const client = new net.Socket()
    client.connect(port, host)

    return new MarabuPeer(client, this)
  }
  save() {
    log.debug(`Persisting ${this.knownPeerAddrs.size} peers to file`)
    const json: string = canonicalize(Array.from(this.knownPeerAddrs))!

    try {
      fs.writeFileSync(conf.PEERS_FILE, json, { encoding: 'utf8' })
    }
    catch (e: any) {
      log.warn(`Failed to write to peers file "${conf.PEERS_FILE}": ${e.message}`)
    }
  }
  async restore() {
    log.debug(`Restoring peers from file`)
    let json: string
    try {
      json = fs.readFileSync(conf.PEERS_FILE, { encoding: 'utf8' })
    }
    catch (e: any) {
      log.info(`Failed to read peers file ${conf.PEERS_FILE}. Initializing file.`)
      let bootstrapAddrs: addr[] = []
      for (let addrStr of conf.BOOTSTRAP_PEERS) {
        bootstrapAddrs.push(await parseAddr(addrStr))
      }
      this.knownPeerAddrs = new Set(bootstrapAddrs)
      log.info(`Initialized peers file with ${bootstrapAddrs.length} bootstrapping peers`)
      this.save()
      return
    }
    let peers

    try {
      peers = JSON.parse(json)
    }
    catch (e: any) {
      log.warn(`Failed to parse peers file "${conf.PEERS_FILE}": ${e.message}`)
    }
    this.knownPeerAddrs = new Set(peers)
  }
}