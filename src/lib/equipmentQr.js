const EQUIPMENT_QR_PREFIX = 'AVR-EQUIPMENT:'

export function getEquipmentQrValue(assetId) {
  return `${EQUIPMENT_QR_PREFIX}${assetId}`
}

export function getAssetIdFromQrValue(value) {
  if (typeof value !== 'string' || !value.startsWith(EQUIPMENT_QR_PREFIX)) {
    return null
  }
  const assetId = value.slice(EQUIPMENT_QR_PREFIX.length).trim()
  return assetId || null
}
