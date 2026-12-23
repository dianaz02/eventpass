import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { BN } from '@coral-xyz/anchor'
import { PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js'
import {
  connection,
  PROGRAM_ID,
  getPhantom,
  getEvents,
  getTickets,
  createEvent,
  buyTicket,
  checkIn,
} from './solana'

import { QRCodeSVG } from 'qrcode.react'
import TicketScanner from './TicketScanner'
import './App.css'

type EventRow = Awaited<ReturnType<typeof getEvents>>[number]
type TicketRow = Awaited<ReturnType<typeof getTickets>>[number]
type Tab = 'events' | 'tickets' | 'organizer'

function short(value: string) {
  return `${value.slice(0, 5)}...${value.slice(-5)}`
}

function formatSol(value: BN) {
  const text = value.toString().padStart(10, '0')
  const decimal = text.slice(-9).replace(/0+$/, '')
  return text.slice(0, -9) + (decimal ? `.${decimal}` : '')
}

function formatDate(seconds: BN) {
  return new Date(seconds.toNumber() * 1000)
    .toLocaleString('ru-RU', {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
}

function coverClass(title: string) {
  const name = title.toLowerCase()
  if (/диплом|выпуск|graduation/.test(name))
    return 'graduation'
  if (/концерт|фестиваль|music|concert/.test(name))
    return 'concert'
  return 'conference'
}

function App() {
  const [tab, setTab] = useState<Tab>('events')
  const [address, setAddress] = useState('')
  const [balance, setBalance] = useState(0)
  const [events, setEvents] = useState<EventRow[]>([])
  const [tickets, setTickets] = useState<TicketRow[]>([])
  const [search, setSearch] = useState('')
  const [eventFilter, setEventFilter] = useState('all')
  const [eventSort, setEventSort] = useState('date')
  const [ticketSearch, setTicketSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [signature, setSignature] = useState('')

  const [title, setTitle] = useState('')
  const [venue, setVenue] = useState('')
  const [date, setDate] = useState('')
  const [price, setPrice] = useState('0.01')
  const [capacity, setCapacity] = useState('50')

  const refresh = useCallback(async () => {
    setLoading(true)

    try {
      const [eventList, ticketList] = await Promise.all([
        getEvents(),
        getTickets(),
      ])

      setEvents(eventList)
      setTickets(ticketList)

      if (address) {
        const amount = await connection.getBalance(
          new PublicKey(address)
        )
        setBalance(amount / LAMPORTS_PER_SOL)
      } else {
        setBalance(0)
      }
    } catch (err) {
      setError(`Ошибка загрузки: ${String(err)}`)
    } finally {
      setLoading(false)
    }
  }, [address])

  useEffect(() => {
    void refresh()
  }, [refresh])

  async function copyTicketAddress(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setError('')
      setSignature('')
      setMessage('Адрес билета скопирован')
    } catch {
      setError('Не удалось скопировать адрес')
    }
  }

  async function connectWallet() {
    setError('')

    try {
      const wallet = getPhantom()

      if (!wallet?.isPhantom) {
        throw new Error(
          'Phantom не найден. Установите расширение Phantom.'
        )
      }

      const result = await wallet.connect()
      setAddress(result.publicKey.toBase58())
      setMessage('Кошелёк подключён')
    } catch (err) {
      setError(String(err))
    }
  }

  async function disconnectWallet() {
    try {
      await getPhantom()?.disconnect()
      setAddress('')
      setMessage('Кошелёк отключён')
    } catch (err) {
      setError(String(err))
    }
  }

  function requireWallet() {
    const wallet = getPhantom()

    if (!wallet?.publicKey || !address) {
      throw new Error('Сначала подключите кошелёк')
    }

    if (wallet.publicKey.toBase58() !== address) {
      throw new Error('Переподключите выбранный кошелёк')
    }

    return wallet
  }

  async function transact(
    action: () => Promise<string>,
    success: string
  ) {
    setBusy(true)
    setError('')
    setSignature('')
    setMessage('Подтвердите транзакцию в Phantom...')

    try {
      const result = await action()
      setSignature(result)
      setMessage(success)
      await refresh()
      return true
    } catch (err) {
      setError(String(err))
      setMessage('')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()

    const startsAt = Math.floor(new Date(date).getTime() / 1000)
    const places = Number(capacity)

    if (!title.trim() || !venue.trim()) {
      setError('Заполните название и место проведения')
      return
    }

    if (!Number.isFinite(startsAt) || startsAt <= Date.now() / 1000) {
      setError('Выберите будущую дату мероприятия')
      return
    }

    if (!/^\d+(\.\d{1,9})?$/.test(price)) {
      setError('Введите корректную цену в SOL')
      return
    }

    if (!Number.isInteger(places) || places < 1 || places > 4294967295) {
      setError('Укажите корректное количество мест')
      return
    }

    const [whole, fraction = ''] = price.split('.')
    const lamports = new BN(whole)
      .mul(new BN(1000000000))
      .add(new BN(fraction.padEnd(9, '0')))

    if (
      lamports.isZero() ||
      lamports.gt(new BN('18446744073709551615'))
    ) {
      setError('Укажите допустимую положительную цену')
      return
    }

    const result = await transact(
      () => createEvent(
        requireWallet(),
        title.trim(),
        venue.trim(),
        startsAt,
        lamports,
        places
      ),
      'Мероприятие успешно создано!'
    )

    if (result) {
      setTitle('')
      setVenue('')
      setDate('')
      setTab('events')
    }
  }

  const myTickets = tickets.filter(
    t => t.account.buyer.toBase58() === address
  )

  const myEvents = events.filter(
    e => e.account.organizer.toBase58() === address
  )

  const organizerTickets = tickets.filter(
    t => myEvents.some(
      e => e.publicKey.equals(t.account.event)
    )
  )

  const visibleEvents = events
    .filter(e => {
      const available =
        e.account.sold < e.account.capacity &&
        e.account.startsAt.toNumber() > Date.now() / 1000

      return `${e.account.title} ${e.account.venue}`
        .toLowerCase().includes(search.toLowerCase()) &&
        (eventFilter === 'all' ||
        (eventFilter === 'available' && available) ||
        (eventFilter === 'mine' &&
          e.account.organizer.toBase58() === address))
    })
    .sort((a, b) => {
      if (eventSort === 'cheap')
        return a.account.price.cmp(b.account.price)
      if (eventSort === 'expensive')
        return b.account.price.cmp(a.account.price)
      return a.account.startsAt.cmp(b.account.startsAt)
    })

  const revenue = organizerTickets.reduce(
    (sum, t) => sum.add(t.account.paid), new BN(0)
  )

  const filteredTickets = organizerTickets.filter(t =>
    `${t.publicKey.toBase58()} ${t.account.buyer.toBase58()}`
      .toLowerCase().includes(ticketSearch.toLowerCase())
  )

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <div className="logo">EP</div>
          <div>
            <strong>EventPass</strong>
            <small>Solana Devnet</small>
          </div>
        </div>

        <nav>
          <button
            className={tab === 'events' ? 'active' : ''}
            onClick={() => setTab('events')}
          >
            Мероприятия
          </button>
          <button
            className={tab === 'tickets' ? 'active' : ''}
            onClick={() => setTab('tickets')}
          >
            Мои билеты
          </button>
          <button
            className={tab === 'organizer' ? 'active' : ''}
            onClick={() => setTab('organizer')}
          >
            Организатор
          </button>
        </nav>

        <div className="wallet">
          {address ? (
            <>
              <div>
                <strong>{balance.toFixed(3)} SOL</strong>
                <small>{short(address)}</small>
              </div>
              <button
                className="secondary"
                onClick={disconnectWallet}
                disabled={busy}
              >
                Выйти
              </button>
            </>
          ) : (
            <button className="primary" onClick={connectWallet}>
              Подключить Phantom
            </button>
          )}
        </div>
      </header>

      <main className="container">
        {tab === 'events' && <>
<div className="hero">
          <span className="network">
            ● SOLANA DEVNET
          </span>
          <h1>Твой билет.<br />Твоё событие.</h1>
          <p>
            Создавайте мероприятия, приобретайте цифровые
            билеты и проверяйте их подлинность в блокчейне.
          </p>
          <button
            className="hero-button"
            onClick={() => setTab('organizer')}
          >
            Создать мероприятие →
          </button>
        </div>

        <div className="stats">
          <div>
            <span>Мероприятий в сети</span>
            <strong>{events.length}</strong>
          </div>
          <div>
            <span>Продано билетов</span>
            <strong>
              {events.reduce((sum, e) => sum + e.account.sold, 0)}
            </strong>
          </div>
          <div>
            <span>Мои билеты</span>
            <strong>{myTickets.length}</strong>
          </div>
        </div>

        </>}
{message && (
          <div className="notice success">
            {message}
            {signature && (
              <a
                href={`https://explorer.solana.com/tx/${signature}?cluster=devnet`}
                target="_blank"
                rel="noreferrer"
              >
                Смотреть транзакцию ↗
              </a>
            )}
          </div>
        )}

        {error && (
          <div className="notice error">
            {error}
            <button onClick={() => setError('')}>×</button>
          </div>
        )}

        {tab === 'events' && (
          <section>
            <div className="section-heading">
              <div>
                <h2>Мероприятия</h2>
                <p>Найдите своё следующее событие</p>
              </div>
              <button className="secondary" onClick={refresh}>
                Обновить
              </button>
            </div>

            <input
              className="search"
              placeholder="Поиск по названию или месту..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />

            <div className="filter-bar">
      <select value={eventFilter}
        aria-label="Фильтр мероприятий"
        onChange={e => setEventFilter(e.target.value)}>
        <option value="all">Все мероприятия</option>
        <option value="available">Есть свободные места</option>
        <option value="mine">Мои мероприятия</option>
      </select>
      <select value={eventSort}
        aria-label="Сортировка"
        onChange={e => setEventSort(e.target.value)}>
        <option value="date">По дате</option>
        <option value="cheap">Сначала дешевле</option>
        <option value="expensive">Сначала дороже</option>
      </select>
    </div>
    {loading && <div className="empty">Загрузка...</div>}

            {!loading && visibleEvents.length === 0 && (
              <div className="empty">
                <h3>Мероприятия не найдены</h3>
                <p>Создайте первое мероприятие в Devnet.</p>
                <button
                  className="primary"
                  onClick={() => setTab('organizer')}
                >
                  Создать мероприятие
                </button>
              </div>
            )}

            <div className="event-grid">
              {visibleEvents.map(({ publicKey, account }) => {
                const mine = account.organizer.toBase58() === address
                const purchased = myTickets.some(
                  t => t.account.event.equals(publicKey)
                )
                const soldOut = account.sold >= account.capacity
                const past = account.startsAt.toNumber() <= Date.now() / 1000

                return (
                  <article className="event-card" key={publicKey.toBase58()}>
                    <div className={`event-cover ${coverClass(account.title)}`}>
                      <span>EventPass</span>
                      
                    </div>

                    <div className="event-content">
                      <div className="event-date">
                        {formatDate(account.startsAt)}
                      </div>
                      <h3>{account.title}</h3>
                      <p>Место: {account.venue}</p>
                      <p>
                        Осталось {account.capacity - account.sold} мест
                      </p>
                      <div className="event-bottom">
                        <strong>{formatSol(account.price)} SOL</strong>
                        <button
                          className="primary"
                          disabled={busy || mine || purchased || soldOut || past}
                          onClick={() => transact(
                            () => buyTicket(
                              requireWallet(),
                              publicKey,
                              account.organizer
                            ),
                            'Билет успешно приобретён!'
                          )}
                        >
                          {mine ? 'Ваше событие'
                            : purchased ? 'Куплено'
                            : soldOut ? 'Нет мест'
                            : past ? 'Завершено'
                            : 'Купить билет'}
                        </button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          </section>
        )}

        {tab === 'tickets' && (
          <section>
            <div className="section-heading">
              <div>
                <h2>Мои билеты</h2>
                <p>Ваши цифровые билеты в блокчейне</p>
              </div>
              <button className="secondary" onClick={refresh}>
                Обновить
              </button>
            </div>

            {!address && (
              <div className="empty">
                Подключите Phantom для просмотра билетов.
              </div>
            )}

            {address && myTickets.length === 0 && (
              <div className="empty">У вас пока нет билетов.</div>
            )}

            <div className="event-grid">
              {myTickets.map(ticket => {
                const event = events.find(e =>
                  e.publicKey.equals(ticket.account.event)
                )

                return (
                  <article className="ticket-card" key={ticket.publicKey.toBase58()}>
                    <div className="ticket-top">
                      <strong>EVENTPASS TICKET</strong>
                      <span className={ticket.account.used ? "status used" : "status"}>
                        {ticket.account.used ? 'Использован' : 'Активен'}
                      </span>
                    </div>
                    <h3>{event?.account.title || 'Мероприятие'}</h3>
                    <p>{event?.account.venue}</p>
                    {event && <p>{formatDate(event.account.startsAt)}</p>}
                    <strong>{formatSol(ticket.account.paid)} SOL</strong>
                    <div className="ticket-qr">
      <QRCodeSVG
        value={`https://explorer.solana.com/address/${ticket.publicKey.toBase58()}?cluster=devnet`}
        size={180}
        marginSize={4}
        level="M"
      />
      <small>{ticket.account.used
        ? 'Билет уже использован'
        : 'Покажите организатору на входе'}</small>
    </div>
    <hr />
                    <small>Адрес билета</small>
                    <code>{ticket.publicKey.toBase58()}</code>
    <button className="secondary copy-button"
      onClick={() => copyTicketAddress(ticket.publicKey.toBase58())}>
      Скопировать адрес
    </button>
                    <a
                      href={`https://explorer.solana.com/address/${ticket.publicKey.toBase58()}?cluster=devnet`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Проверить в Explorer ↗
                    </a>
                  </article>
                )
              })}
            </div>
          </section>
        )}

        {tab === 'organizer' && (
          <section>
            <div className="section-heading">
              <div>
                <h2>Кабинет организатора</h2>
                <p>Управляйте событиями и проверяйте билеты</p>
              </div>
            </div>

            {address && <div className="stats">
      <div><span>Мои мероприятия</span>
        <strong>{myEvents.length}</strong></div>
      <div><span>Продано билетов</span>
        <strong>{organizerTickets.length}</strong></div>
      <div><span>Выручка</span>
        <strong>{formatSol(revenue)} SOL</strong></div>
    </div>}
    {address && myEvents.length > 0 && (
      <div className="event-form">
        <h3>Мои мероприятия</h3>
        {myEvents.map(e => (
          <div className="sales-row" key={e.publicKey.toBase58()}>
            <strong>{e.account.title}</strong>
            <p>Продано {e.account.sold} из {e.account.capacity}</p>
            <progress value={e.account.sold}
              max={e.account.capacity} />
          </div>
        ))}
      </div>
    )}
    <form className="event-form" onSubmit={handleCreate}>
              <h3>Новое мероприятие</h3>

              <div className="form-grid">
                <label>
                  Название
                  <input required value={title}
                    onChange={e => setTitle(e.target.value)}
                    placeholder="Название мероприятия" />
                </label>

                <label>
                  Место проведения
                  <input required value={venue}
                    onChange={e => setVenue(e.target.value)}
                    placeholder="Алматы, AlmaU" />
                </label>

                <label>
                  Дата и время
                  <input required type="datetime-local" value={date}
                    onChange={e => setDate(e.target.value)} />
                </label>

                <label>
                  Цена в SOL
                  <input required value={price}
                    onChange={e => setPrice(e.target.value)} />
                </label>

                <label>
                  Количество мест
                  <input required type="number" min="1" value={capacity}
                    onChange={e => setCapacity(e.target.value)} />
                </label>
              </div>

              <button className="primary" disabled={busy || !address} type="submit">
                Создать мероприятие в Solana
              </button>
            </form>

            <h2 className="subheading">Проверка билетов</h2>

            {address && <TicketScanner onScan={setTicketSearch} />}
            <p>Перед подтверждением проверьте, что билет принадлежит посетителю.</p>

            {!address && (
              <div className="empty">Подключите кошелёк организатора.</div>
            )}

            {address && organizerTickets.length === 0 && (
              <div className="empty">Пока нет приобретённых билетов.</div>
            )}

            <input className="search"
      placeholder="Введите адрес билета или покупателя"
      value={ticketSearch}
      onChange={e => setTicketSearch(e.target.value)} />

      <button
        type="button"
        className="ticket-search-clear"
        disabled={!ticketSearch}
        onClick={() => setTicketSearch('')}
      >
        Очистить поиск
      </button>
    {organizerTickets.length > 0 &&
      filteredTickets.length === 0 && (
        <div className="empty">Билеты не найдены</div>
    )}
    {filteredTickets.map(ticket => (
              <div className="checkin-row" key={ticket.publicKey.toBase58()}>
                <div>
                  <strong>Билет {short(ticket.publicKey.toBase58())}</strong>
                  <small>
                    Покупатель: {ticket.account.buyer.toBase58()}
                  </small>
                </div>
                <button
                  className="primary"
                  disabled={busy || ticket.account.used}
                  onClick={() => transact(
                    () => checkIn(
                      requireWallet(),
                      ticket.account.event,
                      ticket.publicKey
                    ),
                    'Посещение подтверждено!'
                  )}
                >
                  {ticket.account.used ? 'Использован' : 'Check-in'}
                </button>
              </div>
            ))}
          </section>
        )}

        <footer>
          <span>EventPass — Solana Devnet · <a href="/images/credits.txt" target="_blank" rel="noreferrer">Авторы фотографий</a></span>
          <a
            href={`https://explorer.solana.com/address/${PROGRAM_ID.toBase58()}?cluster=devnet`}
            target="_blank"
            rel="noreferrer"
          >
            Smart Contract ↗
          </a>
        </footer>
      </main>
    </div>
  )
}

export default App