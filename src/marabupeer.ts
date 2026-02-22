import { Peer } from './peer'
import { conf } from './conf'
import {
  MessageSchema, type Message,
  HelloMessageSchema, type HelloMessage,
  ErrorMessageSchema, type ErrorMessage,
  GetPeersMessageSchema, type GetPeersMessage,
  PeersMessageSchema, type PeersMessage
} from './protocol'
import * as z from 'zod'
import * as semver from 'semver'
import canonicalize from 'canonicalize'
import { Socket } from 'net'

const PROTOCOL_VERSION = '0.10.0'

type MessageHandler<T> = (this: MarabuPeer, message: T) => void
// holds a list of methods that handle protocol messages,
// one for each message type, for dispatching purposes
const handlers = new Map<string, MessageHandler<Message>>()

export class MarabuPeer extends Peer {
  handshook = false

  constructor(socket: Socket) {
    super(socket)
    this.sendHello()
    this.sendGetPeers()
  }
  protected override onNetworkMessage(message: any): void {
    let parsedMessage: Message | undefined

    try {
      message = MessageSchema.parse(message)
    }
    catch (e) {
      if (e instanceof z.ZodError) {
        // we don't understand this message type... yet
        this.log.warn(`Unrecognized message: ${message}. Issues: ${e.issues}`)
      }
      else {
        this.error(`Unknown error when parsing protocol message: ${message}`)
      }
      return
    }
    this.log.debug(`Parsed protocol message`)

    this.dispatchMessage(message)
  }
  dispatchMessage(message: Message) {
    const handler = handlers.get(message.type)
    handler?.bind(this, message)
  }
  @handle('hello')
  handleHello(message: HelloMessage) {
    this.log.info(`Peer handshook with agent "${message.agent}" and version ${message.version}`)
    if (!semver.satisfies(message.version, '0.1.x')) {
      this.error(`Peer is running incompatible version ${message.version}`)
    }
    this.handshook = true
    this.log.info('Handshake completed')
  }
  @handle('getpeers')
  handleGetPeers(message: GetPeersMessage) {
    this.log.info(`Peer requested our peers`)
    this.sendPeers()
  }
  @handle('peers')
  handlePeers(message: PeersMessage) {
    this.log.info(`Peer reported known peers: ${message.peers}`)
    // TODO
  }
  @handle('error')
  handleError(message: ErrorMessage) {
    // log remote error and disconnect
    this.error(`Peer reports error ${message.name}: ${message.description}`)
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

// Decorator used for dispatching
function handle<K extends Message["type"]>(type: K) {
  return function (handler: MessageHandler<Extract<Message, {type: K}>>) {
    handlers.set(type, handler as MessageHandler<Message>)
  }
}
