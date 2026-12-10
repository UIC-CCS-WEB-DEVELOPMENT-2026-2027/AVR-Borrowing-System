import { useCallback, useEffect, useState } from 'react'
import { BorrowingContext } from '@/context/borrowingValue'
import {
  DESK_CLOSE_HOUR,
  DESK_OPEN_HOUR,
  MAX_ACTIVE_LOANS_PER_STUDENT,
  MAX_LOAN_HOURS,
  MIN_LEAD_MINUTES,
} from '@/lib/borrowRules'

const initialEquipment = [
  { id: 'AVR-CAM-01', name: 'Canon EOS R50 Camera Kit', category: 'Camera', location: 'AVR Storage', status: 'available' },
  { id: 'AVR-AUD-02', name: 'Wireless Microphone Set', category: 'Audio', location: 'AVR Storage', status: 'available' },
  { id: 'AVR-DIS-03', name: 'Epson PowerLite Projector', category: 'Display', location: 'AVR Storage', status: 'available' },
  { id: 'AVR-AUD-04', name: 'Portable PA Speaker', category: 'Audio', location: 'AVR Storage', status: 'available' },
  { id: 'AVR-CAM-05', name: 'DJI Osmo Mobile Gimbal', category: 'Camera', location: 'AVR Storage', status: 'available' },
  { id: 'AVR-LGT-06', name: 'LED Lighting Kit', category: 'Lighting', location: 'AVR Storage', status: 'maintenance' },
  { id: 'AVR-DIS-07', name: 'HDMI Capture Card', category: 'Display', location: 'AVR Storage', status: 'available' },
  { id: 'AVR-AUD-08', name: 'USB Audio Interface', category: 'Audio', location: 'AVR Storage', status: 'available' },
]

const BORROWING_STATE_KEY = 'avr-borrowing-state'

function normalizeLoan(loan) {
  return {
    ...loan,
    status: loan.status === 'reserved' ? 'reserved' : 'checked-out',
    ...(loan.status === 'reserved' && !loan.createdAt ? { createdAt: loan.borrowedAt } : {}),
  }
}

function readBorrowingState() {
  try {
    const stored = window.sessionStorage.getItem(BORROWING_STATE_KEY)
    if (!stored) return null
    const state = JSON.parse(stored)
    if (
      !state ||
      !Array.isArray(state.equipment) ||
      !Array.isArray(state.activeLoans) ||
      !Array.isArray(state.history) ||
      !Array.isArray(state.notifications)
    ) {
      throw new Error('Stored borrowing data is invalid.')
    }
    return {
      equipment: state.equipment,
      activeLoans: state.activeLoans.map(normalizeLoan),
      history: state.history,
      notifications: state.notifications,
    }
  } catch (error) {
    console.error('Unable to restore AVR borrowing data from session storage.', error)
    return null
  }
}

function makeStudentName(email) {
  return email
    .split('@')[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export function BorrowingProvider({ children }) {
  const [storedState] = useState(readBorrowingState)
  const [equipment, setEquipment] = useState(storedState?.equipment ?? initialEquipment)
  const [activeLoans, setActiveLoans] = useState(storedState?.activeLoans ?? [])
  const [history, setHistory] = useState(storedState?.history ?? [])
  const [notifications, setNotifications] = useState(storedState?.notifications ?? [])
  const [confirmedLoanId, setConfirmedLoanId] = useState(null)

  const validateEquipmentFields = ({ name, category, location, imageUrl }) => {
    if (![name, category, location].every((value) => typeof value === 'string' && value.trim())) {
      return { error: 'Name, category, and location are required.' }
    }
    if (imageUrl && (typeof imageUrl !== 'string' || !imageUrl.startsWith('data:image/'))) {
      return { error: 'Choose a valid image file.' }
    }
    return null
  }

  const addEquipment = ({ id, name, category, location, imageUrl }) => {
    if (typeof id !== 'string' || !id.trim()) {
      return { error: 'Asset ID is required.' }
    }
    const fieldsError = validateEquipmentFields({ name, category, location, imageUrl })
    if (fieldsError) return fieldsError
    if (equipment.some((item) => item.id.toLowerCase() === id.trim().toLowerCase())) {
      return { error: 'An equipment item with that asset ID already exists.' }
    }
    setEquipment((current) => [
      ...current,
      {
        id: id.trim(),
        name: name.trim(),
        category: category.trim(),
        location: location.trim(),
        ...(imageUrl ? { imageUrl } : {}),
        status: 'available',
      },
    ])
    return { ok: true }
  }

  const updateEquipment = (id, { name, category, location, imageUrl }) => {
    const item = equipment.find((entry) => entry.id === id)
    if (!item) return { error: 'Equipment item was not found.' }
    const fieldsError = validateEquipmentFields({ name, category, location, imageUrl })
    if (fieldsError) return fieldsError
    setEquipment((current) =>
      current.map((entry) =>
        entry.id === id
          ? {
            ...entry,
            name: name.trim(),
            category: category.trim(),
            location: location.trim(),
            imageUrl: imageUrl || undefined,
          }
          : entry,
      ),
    )
    return { ok: true }
  }

  const setEquipmentStatus = (id, status) => {
    if (!['available', 'maintenance'].includes(status)) {
      return { error: 'Equipment status must be Available or Maintenance.' }
    }
    const item = equipment.find((entry) => entry.id === id)
    if (!item) return { error: 'Equipment item was not found.' }
    if (item.status === 'checked-out' || item.status === 'reserved' || activeLoans.some((loan) => loan.equipmentId === id)) {
      return { error: 'Checked-out or reserved equipment cannot be moved to another status.' }
    }
    setEquipment((current) =>
      current.map((entry) => (entry.id === id ? { ...entry, status } : entry)),
    )
    return { ok: true }
  }

  const borrowEquipment = ({ email, equipmentIds, equipmentId, returnAt, room, name }) => {
    const requestedIds = [...new Set(equipmentIds ?? (equipmentId ? [equipmentId] : []))]
    if (requestedIds.length < 1 || requestedIds.length > MAX_ACTIVE_LOANS_PER_STUDENT) {
      return { error: `Choose between 1 and ${MAX_ACTIVE_LOANS_PER_STUDENT} equipment items.` }
    }
    const items = requestedIds.map((id) => equipment.find((entry) => entry.id === id))
    if (items.some((item) => !item || item.status !== 'available')) {
      return { error: 'One or more items are no longer available. Review your selection.' }
    }
    const now = Date.now()
    const studentLoans = activeLoans.filter((loan) => loan.email === email)
    if (studentLoans.length + requestedIds.length > MAX_ACTIVE_LOANS_PER_STUDENT) {
      return { error: `You can have at most ${MAX_ACTIVE_LOANS_PER_STUDENT} active loans at a time.` }
    }
    if (studentLoans.some((loan) => loan.status === 'checked-out' && new Date(loan.returnAt).getTime() < now)) {
      return { error: 'Return your overdue item before borrowing again.' }
    }
    const returnTimestamp = new Date(returnAt).getTime()
    if (!Number.isFinite(returnTimestamp)) {
      return { error: 'Choose a valid return date and time.' }
    }
    if (returnTimestamp < now + MIN_LEAD_MINUTES * 60 * 1000) {
      return { error: `Choose a return time at least ${MIN_LEAD_MINUTES} minutes from now.` }
    }
    if (returnTimestamp > now + MAX_LOAN_HOURS * 60 * 60 * 1000) {
      return { error: `Return time cannot be more than ${MAX_LOAN_HOURS} hours from now.` }
    }
    const returnDate = new Date(returnTimestamp)
    const returnMinutes = returnDate.getHours() * 60 + returnDate.getMinutes()
    if (returnMinutes < DESK_OPEN_HOUR * 60 || returnMinutes > DESK_CLOSE_HOUR * 60) {
      const openingPeriod = DESK_OPEN_HOUR < 12 ? 'AM' : 'PM'
      const closingPeriod = DESK_CLOSE_HOUR < 12 ? 'AM' : 'PM'
      const openingHour = DESK_OPEN_HOUR % 12 || 12
      const closingHour = DESK_CLOSE_HOUR % 12 || 12
      return { error: `Choose a return time between ${openingHour}:00 ${openingPeriod} and ${closingHour}:00 ${closingPeriod}.` }
    }
    const existingLoanIds = [
      ...activeLoans.map((loan) => loan.id),
      ...history.map((entry) => entry.loanId),
    ]
    const highestLoanNumber = existingLoanIds.reduce((highest, id) => {
      const match = /^AVR-\d{4}-(\d+)$/.exec(id)
      return match ? Math.max(highest, Number(match[1])) : highest
    }, 0)
    let nextLoanNumber = highestLoanNumber + 1
    const requestId = window.crypto.randomUUID()
    const timestamp = new Date(now).toISOString()
    const loans = items.map((item) => {
      let loanId = `AVR-${new Date(now).getFullYear()}-${String(nextLoanNumber).padStart(4, '0')}`
      while (existingLoanIds.includes(loanId)) {
        nextLoanNumber += 1
        loanId = `AVR-${new Date(now).getFullYear()}-${String(nextLoanNumber).padStart(4, '0')}`
      }
      existingLoanIds.push(loanId)
      nextLoanNumber += 1
      return {
        id: loanId,
        requestId,
        equipmentId: item.id,
        status: 'reserved',
        studentName: name || makeStudentName(email),
        email,
        room,
        createdAt: timestamp,
        borrowedAt: timestamp,
        returnAt: new Date(returnTimestamp).toISOString(),
      }
    })
    setEquipment((current) =>
      current.map((entry) =>
        requestedIds.includes(entry.id) ? { ...entry, status: 'reserved' } : entry,
      ),
    )
    setActiveLoans((current) => [...loans, ...current])
    setHistory((current) => [
      ...loans.map((loan) => ({
        id: `H-${window.crypto.randomUUID()}`,
        loanId: loan.id,
        equipmentName: equipment.find((item) => item.id === loan.equipmentId).name,
        studentName: loan.studentName,
        email,
        room,
        action: 'Reserved',
        timestamp: timestamp,
      })),
      ...current,
    ])
    setNotifications((current) => [
      {
        id: `N-${window.crypto.randomUUID()}`,
        title: 'New borrowing request',
        message: `${loans[0].studentName} reserved ${items.map((item) => item.name).join(' and ')}.`,
        time: timestamp,
        kind: 'request',
        read: false,
      },
      ...current,
    ])
    loans.forEach((loan) => {
      const item = items.find((entry) => entry.id === loan.equipmentId)
      try {
        window.sessionStorage.setItem(
          `avr-confirmation-${loan.id}`,
          JSON.stringify({ loan, equipment: item }),
        )
      } catch (error) {
        console.error('Unable to save the AVR confirmation for this session.', error)
      }
    })
    setConfirmedLoanId(loans[0].id)
    return { loanId: loans[0].id, loanIds: loans.map((loan) => loan.id) }
  }

  const releaseLoan = (loanId) => {
    const loan = activeLoans.find((entry) => entry.id === loanId)
    if (!loan) return { error: 'Reservation was not found.' }
    if (loan.status !== 'reserved') return { error: 'This reservation has already been released.' }
    const timestamp = new Date().toISOString()
    const updatedLoan = { ...loan, status: 'checked-out', borrowedAt: timestamp }
    const item = equipment.find((entry) => entry.id === loan.equipmentId)
    const updatedItem = item ? { ...item, status: 'checked-out' } : null
    setActiveLoans((current) => current.map((entry) => entry.id === loanId ? updatedLoan : entry))
    setEquipment((current) =>
      current.map((entry) => entry.id === loan.equipmentId ? { ...entry, status: 'checked-out' } : entry),
    )
    setHistory((current) => [
      {
        id: `H-${Date.now()}`,
        loanId,
        equipmentName: item?.name ?? 'Equipment',
        studentName: loan.studentName,
        email: loan.email,
        room: loan.room,
        action: 'Picked up',
        timestamp,
      },
      ...current,
    ])
    try {
      window.sessionStorage.setItem(
        `avr-confirmation-${loanId}`,
        JSON.stringify({ loan: updatedLoan, equipment: updatedItem ?? item }),
      )
    } catch (error) {
      console.error('Unable to update the AVR confirmation for this session.', error)
    }
    return { ok: true }
  }

  const cancelReservation = useCallback((loanId) => {
    const loan = activeLoans.find((entry) => entry.id === loanId)
    if (!loan || loan.status !== 'reserved') return false
    const item = equipment.find((entry) => entry.id === loan.equipmentId)
    const timestamp = new Date().toISOString()
    setActiveLoans((current) => current.filter((entry) => entry.id !== loanId))
    setEquipment((current) =>
      current.map((entry) =>
        entry.id === loan.equipmentId ? { ...entry, status: 'available' } : entry,
      ),
    )
    setHistory((current) => [
      {
        id: `H-${Date.now()}`,
        loanId,
        equipmentName: item?.name ?? 'Equipment',
        studentName: loan.studentName,
        email: loan.email,
        room: loan.room,
        action: 'Cancelled',
        timestamp,
      },
      ...current,
    ])
    setNotifications((current) => [
      {
        id: `N-${Date.now()}`,
        title: 'Reservation cancelled',
        message: `${loan.studentName}'s reservation for ${item?.name ?? 'equipment'} was cancelled.`,
        time: timestamp,
        kind: 'cancelled',
        read: false,
      },
      ...current,
    ])
    try {
      window.sessionStorage.removeItem(`avr-confirmation-${loanId}`)
    } catch (error) {
      console.error('Unable to remove the cancelled AVR confirmation from this session.', error)
    }
    return true
  }, [activeLoans, equipment])

  const returnEquipment = (loanId, { condition = 'good', notes = '' } = {}) => {
    const loan = activeLoans.find((entry) => entry.id === loanId)
    if (!loan || loan.status !== 'checked-out') return false
    if (!['good', 'damaged', 'missing-parts'].includes(condition)) {
      return { error: 'Choose a valid item condition.' }
    }
    const item = equipment.find((entry) => entry.id === loan.equipmentId)
    const timestamp = new Date().toISOString()
    setActiveLoans((current) => current.filter((entry) => entry.id !== loanId))
    setEquipment((current) =>
      current.map((entry) =>
        entry.id === loan.equipmentId
          ? { ...entry, status: condition === 'good' ? 'available' : 'maintenance' }
          : entry,
      ),
    )
    setHistory((current) => [
      {
        id: `H-${Date.now()}`,
        loanId,
        equipmentName: item?.name ?? 'Equipment',
        studentName: loan.studentName,
        email: loan.email,
        room: loan.room,
        action: 'Returned',
        timestamp,
        condition,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      },
      ...current,
    ])
    setNotifications((current) => [
      {
        id: `N-${Date.now()}`,
        title: condition === 'good' ? 'Item returned' : 'Item returned with issues',
        message: condition === 'good'
          ? `${loan.studentName} returned ${item?.name ?? 'equipment'}.`
          : `${item?.name ?? 'Equipment'} returned with issues (${condition})`,
        time: timestamp,
        kind: 'return',
        read: false,
      },
      ...current,
    ])
    try {
      window.sessionStorage.removeItem(`avr-confirmation-${loanId}`)
    } catch (error) {
      console.error('Unable to remove the returned AVR confirmation from this session.', error)
    }
    return true
  }

  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        BORROWING_STATE_KEY,
        JSON.stringify({ equipment, activeLoans, history, notifications }),
      )
    } catch (error) {
      console.error('Unable to save AVR borrowing data to session storage.', error)
    }
  }, [equipment, activeLoans, history, notifications])

  useEffect(() => {
    const cancelExpiredReservations = () => {
      const cutoff = Date.now() - 2 * 60 * 60 * 1000
      activeLoans
        .filter((loan) =>
          loan.status === 'reserved' &&
          Number.isFinite(new Date(loan.createdAt).getTime()) &&
          new Date(loan.createdAt).getTime() <= cutoff,
        )
        .forEach((loan) => cancelReservation(loan.id))
    }
    cancelExpiredReservations()
    const interval = window.setInterval(cancelExpiredReservations, 60_000)
    return () => window.clearInterval(interval)
  }, [activeLoans, cancelReservation])

  const markNotificationRead = (notificationId) =>
    setNotifications((current) =>
      current.map((notification) =>
        notification.id === notificationId
          ? { ...notification, read: true }
          : notification,
      ),
    )

  const value = {
    equipment,
    activeLoans,
    history,
    notifications,
    confirmedLoanId,
    addEquipment,
    updateEquipment,
    setEquipmentStatus,
    borrowEquipment,
    releaseLoan,
    cancelReservation,
    returnEquipment,
    markNotificationRead,
  }

  return (
    <BorrowingContext.Provider value={value}>
      {children}
    </BorrowingContext.Provider>
  )
}
