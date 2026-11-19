/**
 * Standard RFC 4122 UUID validation utility
 * Validates 128-bit hex strings with 4 hyphens (8-4-4-4-12)
 */
export function isValidUUID(id) {
  if (!id || typeof id !== 'string') return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id.trim());
}

export default isValidUUID;
