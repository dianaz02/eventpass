use anchor_lang::prelude::*;

declare_id!("4SSu2MrREotU78crBtdBtQAxJPFZrjUowZ3MUV5pX1oY");

#[program]
pub mod eventpass {
    use super::*;

    pub fn create_event(
        ctx: Context<CreateEvent>,
        event_id: u64,
        title: String,
        venue: String,
        starts_at: i64,
        price: u64,
        capacity: u32,
    ) -> Result<()> {
        require!(
            !title.trim().is_empty() && title.len() <= 80,
            EventError::InvalidTitle
        );
        require!(
            !venue.trim().is_empty() && venue.len() <= 80,
            EventError::InvalidVenue
        );
        require!(
            starts_at > Clock::get()?.unix_timestamp,
            EventError::InvalidDate
        );
        require!(price > 0, EventError::InvalidPrice);
        require!(
            capacity > 0 && capacity <= 10000,
            EventError::InvalidCapacity
        );

        let event = &mut ctx.accounts.event;

        event.organizer = ctx.accounts.organizer.key();
        event.event_id = event_id;
        event.title = title;
        event.venue = venue;
        event.starts_at = starts_at;
        event.price = price;
        event.capacity = capacity;
        event.sold = 0;
        event.bump = ctx.bumps.event;

        Ok(())
    }

    pub fn buy_ticket(ctx: Context<BuyTicket>) -> Result<()> {
        let event = &mut ctx.accounts.event;

        require!(
            Clock::get()?.unix_timestamp < event.starts_at,
            EventError::SalesClosed
        );
        require!(
            event.sold < event.capacity,
            EventError::SoldOut
        );
        require_keys_neq!(
            ctx.accounts.buyer.key(),
            event.organizer,
            EventError::OwnEvent
        );

        let transfer = anchor_lang::system_program::Transfer {
            from: ctx.accounts.buyer.to_account_info(),
            to: ctx.accounts.organizer.to_account_info(),
        };

        anchor_lang::system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                transfer,
            ),
            event.price,
        )?;

        let ticket = &mut ctx.accounts.ticket;

        ticket.event = event.key();
        ticket.buyer = ctx.accounts.buyer.key();
        ticket.paid = event.price;
        ticket.used = false;
        ticket.bump = ctx.bumps.ticket;

        event.sold += 1;

        Ok(())
    }

    pub fn check_in(ctx: Context<CheckIn>) -> Result<()> {
        let ticket = &mut ctx.accounts.ticket;

        require!(!ticket.used, EventError::AlreadyUsed);

        ticket.used = true;

        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(event_id: u64)]
pub struct CreateEvent<'info> {
    #[account(mut)]
    pub organizer: Signer<'info>,

    #[account(
        init,
        payer = organizer,
        space = 8 + Event::INIT_SPACE,
        seeds = [
            b"event",
            organizer.key().as_ref(),
            &event_id.to_le_bytes()
        ],
        bump
    )]
    pub event: Account<'info, Event>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct BuyTicket<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,

    #[account(
        mut,
        has_one = organizer,
        seeds = [
            b"event",
            event.organizer.as_ref(),
            &event.event_id.to_le_bytes()
        ],
        bump = event.bump
    )]
    pub event: Account<'info, Event>,

    #[account(mut)]
    pub organizer: SystemAccount<'info>,

    #[account(
        init,
        payer = buyer,
        space = 8 + Ticket::INIT_SPACE,
        seeds = [
            b"ticket",
            event.key().as_ref(),
            buyer.key().as_ref()
        ],
        bump
    )]
    pub ticket: Account<'info, Ticket>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CheckIn<'info> {
    pub organizer: Signer<'info>,

    #[account(
        has_one = organizer,
        seeds = [
            b"event",
            event.organizer.as_ref(),
            &event.event_id.to_le_bytes()
        ],
        bump = event.bump
    )]
    pub event: Account<'info, Event>,

    #[account(
        mut,
        has_one = event,
        seeds = [
            b"ticket",
            event.key().as_ref(),
            ticket.buyer.as_ref()
        ],
        bump = ticket.bump
    )]
    pub ticket: Account<'info, Ticket>,
}

#[account]
#[derive(InitSpace)]
pub struct Event {
    pub organizer: Pubkey,
    pub event_id: u64,

    #[max_len(80)]
    pub title: String,

    #[max_len(80)]
    pub venue: String,

    pub starts_at: i64,
    pub price: u64,
    pub capacity: u32,
    pub sold: u32,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Ticket {
    pub event: Pubkey,
    pub buyer: Pubkey,
    pub paid: u64,
    pub used: bool,
    pub bump: u8,
}

#[error_code]
pub enum EventError {
    #[msg("Invalid event title")]
    InvalidTitle,

    #[msg("Invalid venue")]
    InvalidVenue,

    #[msg("Event date must be in the future")]
    InvalidDate,

    #[msg("Ticket price must be positive")]
    InvalidPrice,

    #[msg("Invalid capacity")]
    InvalidCapacity,

    #[msg("Ticket sales are closed")]
    SalesClosed,

    #[msg("All tickets are sold out")]
    SoldOut,

    #[msg("Organizer cannot buy own ticket")]
    OwnEvent,

    #[msg("Ticket has already been used")]
    AlreadyUsed,
}