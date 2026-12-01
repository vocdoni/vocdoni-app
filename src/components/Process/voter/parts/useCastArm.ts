import { useEffect, useState } from 'react'
import { VOTER_CAST_ARM_MS } from '../live'

/**
 * Whether a ballot's cast button is armed: off for a moment after the screen opens, so a double tap never casts
 * (gate F1).
 */
export const useCastArm = (): boolean => {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setArmed(true), VOTER_CAST_ARM_MS)
    return () => clearTimeout(timer)
  }, [])
  return armed
}
