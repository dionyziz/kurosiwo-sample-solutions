import { Peer } from './peer'
import conf from '../conf'
import {
  MessageSchema, type Message,
  type HelloMessage,
  type ErrorMessage,
  type GetPeersMessage,
  type PeersMessage,
  type IHaveObjectMessage,
  type GetObjectMessage,
  type ObjectMessage,
  type MarabuError,
  type MarabuObject
} from './protocol'
import * as z from 'zod'
import * as semver from 'semver'
import { Socket } from 'net'
import type { PeerManager } from './peermanager'
import { log } from '../log'
import canonicalize from 'canonicalize'
import { hash, validateObject, objectManager } from '../objectmanager'

const PROTOCOL_VERSION = '0.10.0'
const PROTOCOL_COMPATIBLE_VERSIONS = '0.10.x'

type MessageHandler<T> = (this: MarabuPeer, message: T) => void
// holds a list of methods that handle protocol messages,
// one for each message type, for dispatching purposes
const handlers = new Map<Message["type"], MessageHandler<Message>>()

export class MarabuPeer extends Peer {
  handshook = false
  peerManager: PeerManager

  constructor(socket: Socket, peerManager: PeerManager) {
    super(socket)
    this.peerManager = peerManager
    this.peerManager.addConnection(this)
    if (socket.readyState === 'open') {
      this.onConnect()
    }
    else {
      socket.on('connect', () => this.onConnect())
    }
    socket.on('error', err => {
      this.sendError('INTERNAL_ERROR', `Socket produced error: ${err}`)
    })
    socket.on('timeout', () => {
      this.sendError('INTERNAL_ERROR', `Socket timed out`)
    })
    socket.on('finish', () => {
      this.sendError('INTERNAL_ERROR', `Socket finished`)
    })
  }
  onConnect() {
    this.sendHello()
    this.sendGetPeers()
  }
  protected override onNetworkMessage(message: any) {
    let parsedMessage: Message | undefined

    try {
      parsedMessage = MessageSchema.parse(message)
    }
    catch (e: any) {
      if (e instanceof z.ZodError) {
        const tree = z.treeifyError<Message>(e as z.ZodError<Message>)
        if (tree.properties?.type?.errors?.includes('Invalid input')) {
          // we don't understand this message type... yet
          this.onParseError(`Unrecognized message type`)
          return
        }
      }
      this.onParseError(`Error "${e.message}" when parsing protocol message: ${canonicalize(message)}`)
      return
    }
    this.log.debug(`Parsed protocol message`)

    this.dispatchMessage(parsedMessage)
  }
  protected override onParseError(description: string) {
    this.error(description, 'INVALID_FORMAT')
  }
  dispatchMessage(message: Message) {
    const handler = handlers.get(message.type)
    if (!this.handshook && message.type !== 'hello') {
      return this.error(`Received a message of type "${message.type}" prior to handshake`, 'INVALID_HANDSHAKE')
    }
    if (handler === undefined) {
      return this.error(`No registered handler to handle message ${message}`)
    }
    this.log.debug(`Using handler ${handler} for message`)
    handler.call(this, message)
  }
  @handle('hello')
  handleHello(message: HelloMessage) {
    this.log.info(`Peer handshook with agent "${message.agent}" and version ${message.version}`)
    if (!semver.satisfies(message.version, PROTOCOL_COMPATIBLE_VERSIONS)) {
      return this.error(`Peer is running incompatible version ${message.version}`, 'INVALID_FORMAT')
    }
    this.handshook = true
    this.log.info('Handshake completed')
  }
  @handle('getpeers')
  handleGetPeers(_: GetPeersMessage) {
    this.log.info(`Peer requested our peers`)
    this.sendPeers()
  }
  @handle('peers')
  handlePeers(message: PeersMessage) {
    this.log.info(`Peer reported known peers: ${message.peers}`)
    const peersToStore: string[] = message.peers.slice(0, conf.MAX_PEERS_PER_NEIGHBOUR)
    this.peerManager.addKnownPeers(peersToStore)
  }
  @handle('error')
  handleError(message: ErrorMessage) {
    // log remote error and disconnect
    this.error(`Peer reports error ${message.name}: ${message.description}`)
  }
  @handle('ihaveobject')
  async handleIHaveObject(message: IHaveObjectMessage) {
    if (!await objectManager.has(message.objectid)) {
      this.sendGetObject(message.objectid)
    }
  }
  @handle('getobject')
  async handleGetObject(message: GetObjectMessage) {
    let obj: MarabuObject | undefined

    this.log.debug('Retrieving object from database')
    obj = await objectManager.get(message.objectid)
    this.log.debug('Retrieved object from database')

    if (obj === undefined) {
      this.sendError('UNFINDABLE_OBJECT', `Object with id ${message.objectid} not found`)
      return
    }
    this.sendObject(obj)
  }
  @handle('object')
  async handleObject(message: ObjectMessage) {
    const [res, err, desc] = await validateObject(message.object)

    if (err !== undefined && desc !== undefined) {
      this.sendError(err, desc)
      return
    }
    await objectManager.put(message.object)

    // broadcast
    for (let peer of this.peerManager.connections) {
      peer.sendIHaveObject(hash(message.object))
    }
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
    const peers = this.peerManager.getKnownPeerAddrs()
    this.log.info('Sending our list of known peers')
    const peersMessage: PeersMessage = {
      type: 'peers',
      peers
    }
    this.log.debug({ peers }, 'Our known peers')
    this.sendMessage(peersMessage)
  }
  sendIHaveObject(objectid: string) {
    const iHaveObjectMessage: IHaveObjectMessage = {
      type: 'ihaveobject',
      objectid
    }
    this.sendMessage(iHaveObjectMessage)
  }
  sendGetObject(objectid: string) {
    const getObjectMessage: GetObjectMessage = {
      type: 'getobject',
      objectid
    }
    this.sendMessage(getObjectMessage)
  }
  sendObject(object: MarabuObject) {
    const objectMessage: ObjectMessage = {
      type: 'object',
      object
    }
    this.sendMessage(objectMessage)
  }
  sendError(name: MarabuError, description: string) {
    const errorMessage: ErrorMessage = {
      type: 'error', name, description
    }
    this.sendMessage(errorMessage)
  }
  protected override error(description: string, name: MarabuError = 'INTERNAL_ERROR') {
    try {
      this.sendError(name, description)
    }
    catch {
      this.log.debug(`Failed to inform peer about "${name}" error: ${description}`)
    }
    super.error(description)
    this.peerManager.removeConnection(this)
  }
}

// Decorator used for dispatching
function handle<K extends Message["type"]>(type: K) {
  return function (handler: MessageHandler<Extract<Message, {type: K}>>) {
    log.debug(`Registering handler ${handler.name} for messages of type ${type}`)
    handlers.set(type, handler as MessageHandler<Message>)
  }
}

log.debug(`Registered ${handlers.size} handlers`)