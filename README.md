# EventPass

Decentralized event ticketing application on Solana Devnet.

## Features

- Phantom wallet connection
- Event creation
- Ticket purchases using test SOL
- QR-code tickets
- QR camera scanner and image recognition
- Ticket verification and check-in
- Duplicate purchase and repeated check-in protection
- Search, filtering and sorting
- Organizer dashboard

## Technologies

Rust, Anchor, Solana, React, TypeScript, Vite, Phantom, jsQR.

## Smart Contract

Network: Solana Devnet

Program ID:
4SSu2MrREotU78crBtdBtQAxJPFZrjUowZ3MUV5pX1oY

[Solana Explorer](https://explorer.solana.com/address/4SSu2MrREotU78crBtdBtQAxJPFZrjUowZ3MUV5pX1oY?cluster=devnet)

## Instructions

- create_event
- buy_ticket
- check_in

## Run Frontend

    cd frontend
    npm ci
    npm run dev

Open http://localhost:5173.

## Testing

Six smart contract tests passed during development.

QR image recognition and ticket lookup were tested on Devnet.

## Limitations

The application uses test SOL.
QR codes identify tickets but do not authenticate visitors.
Tickets are program accounts, not NFTs.

## University

Almaty Management University
Information Systems, 2026
