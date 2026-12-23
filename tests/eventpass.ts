import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Eventpass } from "../target/types/eventpass";
import { assert } from "chai";

describe("EventPass", () => {
  const provider = anchor.AnchorProvider.env();

  anchor.setProvider(provider);

  const program = anchor.workspace.Eventpass as Program<Eventpass>;

  const organizer = provider.wallet.publicKey;
  const buyer = anchor.web3.Keypair.generate();

  const eventId = new anchor.BN(Date.now());
  const price = new anchor.BN(10_000_000);
  const startsAt = new anchor.BN(
    Math.floor(Date.now() / 1000) + 86400
  );

  const [eventPda] = anchor.web3.PublicKey.findProgramAddressSync(
    [
      Buffer.from("event"),
      organizer.toBuffer(),
      eventId.toArrayLike(Buffer, "le", 8),
    ],
    program.programId
  );

  const [ticketPda] = anchor.web3.PublicKey.findProgramAddressSync(
    [
      Buffer.from("ticket"),
      eventPda.toBuffer(),
      buyer.publicKey.toBuffer(),
    ],
    program.programId
  );

  before(async () => {
    const signature = await provider.connection.requestAirdrop(
      buyer.publicKey,
      anchor.web3.LAMPORTS_PER_SOL
    );

    await provider.connection.confirmTransaction(
      signature,
      "confirmed"
    );
  });

  it("Creates an event", async () => {
    const signature = await program.methods
      .createEvent(
        eventId,
        "Almaty Tech Meetup",
        "AlmaU",
        startsAt,
        price,
        30
      )
      .accountsStrict({
        organizer,
        event: eventPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    const event = await program.account.event.fetch(eventPda);

    assert.equal(event.title, "Almaty Tech Meetup");
    assert.equal(event.capacity, 30);
    assert.equal(event.sold, 0);

    console.log("Create event:", signature);
  });

  it("Buys a ticket with SOL", async () => {
    const signature = await program.methods
      .buyTicket()
      .accountsStrict({
        buyer: buyer.publicKey,
        event: eventPda,
        organizer,
        ticket: ticketPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([buyer])
      .rpc();

    const ticket = await program.account.ticket.fetch(ticketPda);
    const event = await program.account.event.fetch(eventPda);

    assert.equal(ticket.buyer.toBase58(), buyer.publicKey.toBase58());
    assert.equal(ticket.paid.toString(), price.toString());
    assert.equal(ticket.used, false);
    assert.equal(event.sold, 1);

    console.log("Buy ticket:", signature);
  });

  it("Rejects a duplicate ticket purchase", async () => {
    let rejected = false;

    try {
      await program.methods
        .buyTicket()
        .accountsStrict({
          buyer: buyer.publicKey,
          event: eventPda,
          organizer,
          ticket: ticketPda,
          systemProgram: anchor.web3.SystemProgram.programId,
        })
        .signers([buyer])
        .rpc();
    } catch {
      rejected = true;
    }

    assert.isTrue(rejected);

    const event = await program.account.event.fetch(eventPda);
    assert.equal(event.sold, 1);
  });

  it("Rejects unauthorized check-in", async () => {
    let rejected = false;

    try {
      await program.methods
        .checkIn()
        .accountsStrict({
          organizer: buyer.publicKey,
          event: eventPda,
          ticket: ticketPda,
        })
        .signers([buyer])
        .rpc();
    } catch {
      rejected = true;
    }

    assert.isTrue(rejected);

    const ticket = await program.account.ticket.fetch(ticketPda);
    assert.isFalse(ticket.used);
  });

  it("Checks in a ticket", async () => {
    const signature = await program.methods
      .checkIn()
      .accountsStrict({
        organizer,
        event: eventPda,
        ticket: ticketPda,
      })
      .rpc();

    const ticket = await program.account.ticket.fetch(ticketPda);

    assert.isTrue(ticket.used);

    console.log("Check-in:", signature);
  });

  it("Rejects repeated check-in", async () => {
    let rejected = false;

    try {
      await program.methods
        .checkIn()
        .accountsStrict({
          organizer,
          event: eventPda,
          ticket: ticketPda,
        })
        .rpc();
    } catch {
      rejected = true;
    }

    assert.isTrue(rejected);
  });
});
