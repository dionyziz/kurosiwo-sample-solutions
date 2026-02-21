import { Socket } from 'net'
import { conf } from './conf'
import { log } from './log'
import assert from 'node:assert'
import {
  MessageSchema, type Message,
  HelloMessageSchema, type HelloMessage,
  ErrorMessageSchema, type ErrorMessage,
  GetPeersMessageSchema, type GetPeersMessage,
  PeersMessageSchema, type PeersMessage
} from './protocol'
import canonicalize from 'canonicalize'
import * as z from 'zod'
import * as semver from 'semver'

const PROTOCOL_VERSION = '0.10.0'

export class Peer {
  socket
  log
  handshook = false

  error(description: string) {
    this.log.error(description)
    this.socket.end()
  }
  onNetworkMessage(networkMessage: string) {
    let messageObj

    this.log.debug(`Received network message: ${networkMessage}`)

    try {
      messageObj = JSON.parse(networkMessage)
    }
    catch (e) {
      this.error(`Invalid JSON message: ${networkMessage}`)
      return
    }
    this.log.debug(`Parsed JSON message`)

    let message: Message | undefined

    try {
      message = MessageSchema.parse(messageObj)
    }
    catch (e) {
      if (e instanceof z.ZodError) {
        // we don't understand this message type... yet
        this.log.warn(`Unrecognized message: ${networkMessage}. Issues: ${e.issues}`)
      }
      else {
        this.error(`Unknown error when parsing protocol message: ${networkMessage}`)
      }
      return
    }
    this.log.debug(`Parsed protocol message`)

    this.handleMessage(message)
  }
  handleMessage(message: Message) {
    switch (message.type) {
      case 'hello':
        this.handleHello(message)
        break
      case 'getpeers':
        this.handleGetPeers(message)
        break
      case 'peers':
        this.handlePeers(message)
        break
      case 'error':
        this.handleError(message)
        break
    }
  }
  handleHello(message: HelloMessage) {
    this.log.info(`Peer handshook with agent "${message.agent}" and version ${message.version}`)
    if (!semver.satisfies(message.version, '0.1.x')) {
      this.error(`Peer is running incompatible version ${message.version}`)
    }
    this.handshook = true
    this.log.info('Handshake completed')
  }
  handleGetPeers(message: GetPeersMessage) {
    this.log.info(`Peer requested our peers`)
    this.sendPeers()
  }
  handlePeers(message: PeersMessage) {
    this.log.info(`Peer reported known peers: ${message.peers}`)
    // TODO
  }
  handleError(message: ErrorMessage) {
    // log remote error and disconnect
    this.error(`Peer reports error ${message.name}: ${message.description}`)
  }
  constructor(socket: Socket) {
    const remoteAddr = `${socket.remoteAddress}:${socket.remotePort}`

    this.log = log.child({ peer: remoteAddr })
    this.log.info(`New connection`)

    let buffer: string = ''

    socket.on('data', data => {
      buffer += data

      // Defragment
      const lines = buffer.split('\n')

      assert(lines.length >= 1)
      while (lines.length > 1) {
        const networkMessage = lines.shift()!
        this.onNetworkMessage(networkMessage)
      }
      assert(lines.length == 1)

      buffer = lines[0]!
    })

    this.socket = socket
    this.sendHello()
    this.sendGetPeers()
  }
  sendHello() {
    const helloMessage: HelloMessage = {
      type: 'hello',
      version: PROTOCOL_VERSION,
      agent: `${conf.AGENT_NAME} ${conf.AGENT_VERSION}`
    }
    this.sendMessage(helloMessage)
  }
  sendGetPeers() {
    const getPeersMessage: GetPeersMessage = {
      type: 'getpeers'
    }
    this.sendMessage(getPeersMessage)
  }
  sendPeers() {
    const peersMessage: PeersMessage = {
      type: 'peers',
      peers: [] // TODO: add real peers
    }
    this.sendMessage(peersMessage)
  }
  sendMessage(message: Message) {
    const networkMessage = canonicalize(message)

    if (networkMessage === undefined) {
      this.error(`Failed to JSON serialize message ${message}`)
      return
    }
    this.socket.write(networkMessage)
  }
}