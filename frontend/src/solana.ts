import { AnchorProvider, Program, BN } from '@coral-xyz/anchor'
import {
  Connection,
  PublicKey,
  SystemProgram,
  clusterApiUrl,
} from '@solana/web3.js'
import type {
  Transaction,
  VersionedTransaction,
} from '@solana/web3.js'
import { Buffer } from 'buffer'

import idl from './idl/eventpass.json'
import type { Eventpass } from './idl/eventpass'

export const connection = new Connection(
  clusterApiUrl('devnet'),
  'confirmed'
)

export const PROGRAM_ID = new PublicKey(idl.address)

export type PhantomWallet = {
  isPhantom: boolean
  publicKey: PublicKey | null

  connect(): Promise<{ publicKey: PublicKey }>
  disconnect(): Promise<void>

  signTransaction<T extends Transaction | VersionedTransaction>(
    transaction: T
  ): Promise<T>

  signAllTransactions<T extends Transaction | VersionedTransaction>(
    transactions: T[]
  ): Promise<T[]>
}

export function getPhantom() {
  const browser = window as Window & {
    phantom?: { solana?: PhantomWallet }
  }

  return browser.phantom?.solana
}

const programIdl = idl as unknown as Eventpass

export const readProgram = new Program<Eventpass>(
  programIdl,
  { connection }
)

function walletAddress(wallet: PhantomWallet) {
  if (!wallet.publicKey) {
    throw new Error('Подключите кошелёк')
  }
  return wallet.publicKey
}

export function getProgram(wallet: PhantomWallet) {
  const provider = new AnchorProvider(
    connection,
    {
      publicKey: walletAddress(wallet),
      signTransaction: wallet.signTransaction.bind(wallet),
      signAllTransactions: wallet.signAllTransactions.bind(wallet),
    },
    {
      commitment: 'confirmed',
      preflightCommitment: 'confirmed',
    }
  )

  return new Program<Eventpass>(programIdl, provider)
}

export async function getEvents() {
  return readProgram.account.event.all()
}

export async function getTickets() {
  return readProgram.account.ticket.all()
}

export async function createEvent(
  wallet: PhantomWallet,
  title: string,
  venue: string,
  startsAt: number,
  priceLamports: BN,
  capacity: number
) {
  const organizer = walletAddress(wallet)
  const eventId = new BN(Date.now())

  const [event] = PublicKey.findProgramAddressSync(
    [
      Buffer.from('event'),
      organizer.toBuffer(),
      eventId.toArrayLike(Buffer, 'le', 8),
    ],
    PROGRAM_ID
  )

  return getProgram(wallet)
    .methods.createEvent(
      eventId,
      title,
      venue,
      new BN(startsAt),
      priceLamports,
      capacity
    )
    .accountsStrict({
      organizer,
      event,
      systemProgram: SystemProgram.programId,
    })
    .rpc()
}

export async function buyTicket(
  wallet: PhantomWallet,
  event: PublicKey,
  organizer: PublicKey
) {
  const buyer = walletAddress(wallet)

  const [ticket] = PublicKey.findProgramAddressSync(
    [
      Buffer.from('ticket'),
      event.toBuffer(),
      buyer.toBuffer(),
    ],
    PROGRAM_ID
  )

  return getProgram(wallet)
    .methods.buyTicket()
    .accountsStrict({
      buyer,
      event,
      organizer,
      ticket,
      systemProgram: SystemProgram.programId,
    })
    .rpc()
}

export async function checkIn(
  wallet: PhantomWallet,
  event: PublicKey,
  ticket: PublicKey
) {
  return getProgram(wallet)
    .methods.checkIn()
    .accountsStrict({
      organizer: walletAddress(wallet),
      event,
      ticket,
    })
    .rpc()
}