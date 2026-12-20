import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  Mail,
  MapPin,
  ShieldCheck,
  Video,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useBorrowing } from '@/context/useBorrowing'
import { useAuth } from '@/context/useAuth'
import { useParams } from 'react-router-dom'
import {
  DESK_CLOSE_HOUR,
  DESK_OPEN_HOUR,
  MAX_ACTIVE_LOANS_PER_STUDENT,
  MAX_LOAN_HOURS,
  MIN_LEAD_MINUTES,
} from '@/lib/borrowRules'
import { formatLongDate } from '@/pages/pageUtils'

function PageTitle({ eyebrow, title, description }) {
  return (
    <div className="page-title-block">
      <span className="eyebrow">{eyebrow}</span>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  )
}

function StepIndicator({ current }) {
  const steps = ['Your account', 'Choose equipment']
  return (
    <div className="steps-indicator">
      {steps.map((step, index) => (
        <div className={`step-item ${index <= current ? 'step-done' : ''}`} key={step}>
          <span className="step-number">{index < current ? <Check size={13} /> : index + 1}</span>
          <span>{step}</span>
          {index < steps.length - 1 && <span className={`step-line ${index < current ? 'complete' : ''}`} />}
        </div>
      ))}
    </div>
  )
}

function toLocalDateTime(value) {
  const date = new Date(value)
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

export function BorrowFormPage({ navigate }) {
  const { equipment, activeLoans, borrowEquipment } = useBorrowing()
  const { user } = useAuth()
  const availableItems = equipment.filter((item) => item.status === 'available')
  const activeLoanCount = activeLoans.filter((loan) => loan.email === user.email).length
  const remainingSlots = Math.max(0, MAX_ACTIVE_LOANS_PER_STUDENT - activeLoanCount)
  const [equipmentIds, setEquipmentIds] = useState([])
  const [returnAt, setReturnAt] = useState(() => toLocalDateTime(Date.now() + 2 * 60 * 60 * 1000))
  const [minimumReturnAt] = useState(() => toLocalDateTime(Date.now() + MIN_LEAD_MINUTES * 60 * 1000))
  const [maximumReturnAt] = useState(() => toLocalDateTime(Date.now() + MAX_LOAN_HOURS * 60 * 60 * 1000))
  const [room, setRoom] = useState('')
  const [error, setError] = useState('')

  const toggleEquipment = (id) => {
    setError('')
    setEquipmentIds((current) => {
      if (current.includes(id)) return current.filter((selectedId) => selectedId !== id)
      if (current.length >= remainingSlots) {
        setError(`You can select up to ${remainingSlots} more item${remainingSlots === 1 ? '' : 's'}.`)
        return current
      }
      return [...current, id]
    })
  }

  const submit = (event) => {
    event.preventDefault()
    if (!event.currentTarget.reportValidity()) return
    const result = borrowEquipment({ email: user.email, name: user.name, equipmentIds, returnAt, room: room.trim() })
    if (result.error) {
      setError(result.error)
      return
    }
    navigate(`confirmation/${result.loanId}`)
  }

  return (
    <div className="page-stack narrow-page">
      <StepIndicator current={1} />
      <PageTitle eyebrow="NEW BORROWING REQUEST" title="What do you need?" description="Your signed-in account details will be added to your borrowing record automatically." />
      <div className="borrow-layout">
        <Card className="form-card">
          <CardHeader><CardTitle>Request details</CardTitle><p>Fields marked with * are required.</p></CardHeader>
          <CardContent>
            <form className="stacked-form" onSubmit={submit}>
              <div className="form-field">
                <span className="field-label">Borrowing as</span>
                <div className="input-with-icon"><Mail size={16} /><Input aria-label="Signed-in student name and email" type="text" value={`${user.name} · ${user.email}`} readOnly /></div>
              </div>
              <div className="form-field">
                <span className="field-label">Equipment <span>*</span></span>
                <span className="field-hint">Select up to {remainingSlots} item{remainingSlots === 1 ? '' : 's'} ({MAX_ACTIVE_LOANS_PER_STUDENT} active items maximum per student).</span>
                <div className="equipment-choice-list">
                  {availableItems.map((item) => {
                    const selected = equipmentIds.includes(item.id)
                    return (
                      <label className={`equipment-choice ${selected ? 'selected' : ''}`} key={item.id}>
                        <input
                          type="checkbox"
                          checked={selected}
                          disabled={!selected && equipmentIds.length >= remainingSlots}
                          onChange={() => toggleEquipment(item.id)}
                        />
                        {item.imageUrl
                          ? <img src={item.imageUrl} alt="" className="equipment-choice-image" />
                          : <span className="equipment-choice-placeholder"><Video size={18} /></span>}
                        <span className="equipment-choice-copy"><strong>{item.name}</strong><small>{item.id} · {item.category}</small></span>
                      </label>
                    )
                  })}
                </div>
                {!availableItems.length && <span className="field-hint">No equipment is currently available to borrow.</span>}
                {!remainingSlots && <span className="field-hint">You already have the maximum number of active items. Return an item before borrowing again.</span>}
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="return-time">Expected return time <span>*</span></label>
                <div className="input-with-icon"><CalendarDays size={16} /><Input id="return-time" type="datetime-local" required min={minimumReturnAt} max={maximumReturnAt} value={returnAt} onChange={(event) => setReturnAt(event.target.value)} /></div>
                <span className="field-hint">Please return equipment to the AVR desk by this time.</span>
                <span className="field-hint">Return times must be between {DESK_OPEN_HOUR % 12 || 12}:00 {DESK_OPEN_HOUR < 12 ? 'AM' : 'PM'} and {DESK_CLOSE_HOUR % 12 || 12}:00 {DESK_CLOSE_HOUR < 12 ? 'AM' : 'PM'}.</span>
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="borrow-room">Room / event location <span>*</span></label>
                <div className="input-with-icon"><MapPin size={16} /><Input id="borrow-room" placeholder="e.g. AVR 302" required value={room} onChange={(event) => setRoom(event.target.value)} /></div>
              </div>
              {error && <p className="form-error">{error}</p>}
              <div className="form-actions">
                <Button type="button" variant="outline" onClick={() => navigate('home')}>Cancel</Button>
                <Button type="submit" className="primary-action" disabled={!equipmentIds.length || !availableItems.length || !remainingSlots}>Confirm borrowing ({equipmentIds.length} item{equipmentIds.length === 1 ? '' : 's'}) <ArrowRight size={16} /></Button>
              </div>
            </form>
          </CardContent>
        </Card>
        <Card className="borrow-tip-card">
          <CardContent>
            <span className="tip-icon"><ShieldCheck size={19} /></span>
            <h3>Before you borrow</h3>
            <ul>
              <li><span>01</span> Check your return time with your instructor.</li>
              <li><span>02</span> Keep all accessories together with the gear.</li>
              <li><span>03</span> Return the equipment to the AVR desk in person.</li>
            </ul>
            <div className="tip-divider" />
            <span className="tip-contact"><Clock3 size={15} /> AVR desk hours <strong>8:00 AM – 5:00 PM</strong></span>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function readStoredConfirmation(loanId) {
  try {
    const stored = window.sessionStorage.getItem(`avr-confirmation-${loanId}`)
    if (!stored) return null
    const confirmation = JSON.parse(stored)
    const { loan, equipment } = confirmation ?? {}
    if (
      !loan ||
      loan.id !== loanId ||
      typeof loan.email !== 'string' ||
      typeof loan.studentName !== 'string' ||
      typeof loan.equipmentId !== 'string' ||
      typeof loan.returnAt !== 'string' ||
      !equipment ||
      equipment.id !== loan.equipmentId ||
      typeof equipment.name !== 'string'
    ) {
      throw new Error('Stored AVR confirmation is invalid.')
    }
    return confirmation
  } catch (error) {
    console.error('Unable to read the AVR confirmation from session storage.', error)
    return null
  }
}

export function ConfirmationPage({ navigate }) {
  const { loanId } = useParams()
  const { activeLoans, equipment } = useBorrowing()
  const { user } = useAuth()
  const activeLoan = activeLoans.find((entry) => entry.id === loanId)
  const storedConfirmation = activeLoan ? null : readStoredConfirmation(loanId)
  const loan = activeLoan ?? storedConfirmation?.loan
  const relatedLoans = activeLoan?.requestId
    ? activeLoans.filter((entry) => entry.requestId === activeLoan.requestId)
    : loan ? [loan] : []
  const authorized = loan && (user.role !== 'student' || loan.email === user.email)
  const item = equipment.find((entry) => entry.id === loan?.equipmentId) ?? storedConfirmation?.equipment

  if (!authorized) {
    return (
      <div className="page-stack">
        <PageTitle eyebrow="BORROWING REQUEST" title="No recent request found." description="Start a borrowing request to see its confirmation here." />
        <Button className="primary-action" onClick={() => navigate('borrow')}>Start a request <ArrowRight size={16} /></Button>
      </div>
    )
  }

  return (
    <div className="confirmation-page">
      <div className="confirmation-heading">
        <span className="success-emblem"><Check size={25} /></span>
        <Badge className="confirmation-badge" variant="secondary">REQUEST CONFIRMED</Badge>
        <h1>You're all set, {loan.studentName.split(' ')[0]}.</h1>
        <p>Your {relatedLoans.length > 1 ? 'items are' : 'item is'} reserved. Show the pickup code{relatedLoans.length > 1 ? 's' : ''} at the AVR desk when collecting your equipment.</p>
      </div>
      <Card className="confirmation-card">
        <div className="confirmation-summary">
          <div className="confirmation-equipment-icon"><Video size={25} /></div>
          <div className="confirmation-equipment"><span>{relatedLoans.length > 1 ? `${relatedLoans.length} ITEMS RESERVED` : 'EQUIPMENT RESERVED'}</span><h2>{relatedLoans.map((entry) => equipment.find((equipmentItem) => equipmentItem.id === entry.equipmentId)?.name ?? (entry.id === loan.id ? item?.name : 'Equipment')).join(', ')}</h2><small>{relatedLoans.map((entry) => entry.equipmentId).join(', ')} <i /> AVR Borrowing System</small></div>
          <Badge className={`status-badge ${loan.status === 'reserved' ? 'status-neutral' : 'status-active'}`} variant="outline">
            {loan.status === 'reserved' ? 'Reserved: show this code at the desk' : 'Checked out'}
          </Badge>
        </div>
        <div className="confirmation-details">
          <div><span>Borrower</span><strong>{loan.studentName}</strong><small>{loan.email}</small></div>
          <div><span>Room / location</span><strong>{loan.room}</strong></div>
          <div><span>Return by</span><strong>{formatLongDate(loan.returnAt)}</strong></div>
        </div>
        <div className="confirmation-code-section">
          {relatedLoans.map((entry) => (
            <div className="code-copy" key={entry.id}><span>{relatedLoans.length > 1 ? entry.equipmentId : 'YOUR PICKUP CODE'}</span><strong>{entry.id}</strong><small>Present this code to the AVR staff member.</small></div>
          ))}
          {relatedLoans.map((entry) => (
            <div className="qr-frame" key={`qr-${entry.id}`}><QRCodeSVG value={entry.id} size={180} level="M" marginSize={2} /><span>SCAN AT THE AVR DESK</span></div>
          ))}
        </div>
      </Card>
      <div className="confirmation-footer-actions">
        <Button variant="outline" onClick={() => navigate('home')}><ArrowLeft size={15} /> Back to home</Button>
        <Button className="primary-action" onClick={() => navigate('return')}>View my borrowing <ChevronRight size={16} /></Button>
      </div>
    </div>
  )
}
