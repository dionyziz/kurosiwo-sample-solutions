import canonicalize from 'canonicalize'
import type { MarabuError, MarabuTxObject } from './net/protocol'
import { hash, objectManager } from './objectmanager'
import forge from 'node-forge'

function unsign(tx: MarabuTxObject) {
  const unsignedTx: MarabuTxObject = structuredClone(tx)

  if (unsignedTx.inputs === undefined) {
    return unsignedTx
  }
  for (let input of unsignedTx.inputs) {
    input.sig = null
  }
  return unsignedTx
}

export async function validate(tx: MarabuTxObject):
    Promise<[boolean, MarabuError | undefined, string | undefined]> {
  const txid = hash(tx)

  if (txid === undefined) {
    return [
      false,
      'INVALID_FORMAT',
      `Transaction ${tx} is unhashable`
    ]
  }

  if (tx.inputs !== undefined) {
    if (tx.height !== undefined) {
      return [
        false,
        'INVALID_FORMAT',
        `Transaction ${txid} is a coinbase transaction with inputs`
      ]
    }
    if (tx.inputs.length === 0) {
      return [
        false,
        'INVALID_FORMAT',
        `Transaction ${txid} has an empty inputs array`
      ]
    }
    const unsignedTx = unsign(tx)
    const unsignedTxStr = canonicalize(unsignedTx)

    if (unsignedTxStr === undefined) {
      throw new Error(`Unserializable unsigned tx ${unsignedTx}`)
    }
    // check Conservation Law
    let valueIn = 0, valueOut = 0

    for (let [i, input] of tx.inputs.entries()) {
      const prevTx = await objectManager.get(input.outpoint.txid)

      if (prevTx === undefined) {
        return [
          false,
          'UNKNOWN_OBJECT',
          `Transaction ${txid} outpoint ${i} points to unknown previous transaction ${input.outpoint.txid}`
        ]
      }
      let prevOutput: { pubkey: string, value: number }

      switch (prevTx.type) {
        case 'block':
          return [
            false,
            'INVALID_FORMAT',
            `Transaction ${txid} outpoint ${i} points to block ${input.outpoint.txid}`
          ]
        case 'transaction':
          if (input.outpoint.index >= prevTx.outputs.length) {
            return [
              false,
              'INVALID_TX_OUTPOINT',
              `Transaction ${txid} outpoint ${i} points to output (${input.outpoint.txid}, ${input.outpoint.index}) index out of bounds`
            ]
          }
          prevOutput = prevTx.outputs[input.outpoint.index]!
          valueIn += prevOutput.value
      }
      if (input.sig === null) {
        return [
          false,
          'INVALID_TX_SIGNATURE',
          `Transaction ${txid} input ${i} is unsigned`
        ]
      }

      let verified = false

      try {
        verified = forge.pki.ed25519.verify({
          message: unsignedTxStr,
          encoding: 'utf8',
          signature: Buffer.from(input.sig, 'hex'),
          publicKey: Buffer.from(prevOutput.pubkey, 'hex')
        })
      }
      catch (e: any) {
        return [
          false,
          'INVALID_TX_SIGNATURE',
          `Transaction ${txid} input ${i} failed to check signature: ${e.message}`
        ]
      }
      if (!verified) {
        return [
          false,
          'INVALID_TX_SIGNATURE',
          `Transaction ${txid} input ${i} has invalid signature`
        ]
      }
    }

    for (let output of tx.outputs) {
      valueOut += output.value
    }

    if (valueIn < valueOut) {
      return [
        false,
        'INVALID_TX_CONSERVATION',
        `Transaction ${txid} spends ${valueOut} but only receives ${valueIn}`
      ]
    }
  }
  else {
    // coinbase transaction
    if (tx.height === undefined) {
      return [
        false,
        'INVALID_FORMAT',
        `Transaction ${txid} has no inputs, but also no height specified`
      ]
    }
  }
  return [true, undefined, undefined]
}
