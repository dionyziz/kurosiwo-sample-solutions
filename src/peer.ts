import { Socket } from 'net'
import { log } from './log'
import assert from 'node:assert'

// Generic network Peer class for any protocol that uses
// TCP with newline-delimited JSON messages.
// Handles basic logic such as defragmentation.
export class Peer {
  socket
  log

  protected onNetworkMessage(message: any) {}

  protected error(description: string) {
    this.log.error(description)
    this.socket.end()
  }
  private onRawNetworkMessage(networkMessage: string) {
    let message

    this.log.debug(`Received network message: ${networkMessage}`)

    try {
      message = JSON.parse(networkMessage)
    }
    catch (e) {
      this.error(`Invalid JSON message: ${networkMessage}`)
      return
    }
    this.log.debug(`Parsed JSON message`)
    this.onNetworkMessage(message)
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
        this.onRawNetworkMessage(networkMessage)
      }
      assert(lines.length == 1)

      buffer = lines[0]!
    })

    this.socket = socket
  }
}