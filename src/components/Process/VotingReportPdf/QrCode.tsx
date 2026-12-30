import { Path, Svg } from '@react-pdf/renderer'
import { encode } from 'uqr'
import { INK } from './styles'

/**
 * A QR code as one vector path. Dark modules are merged into horizontal runs, so no hairline shows between them.
 * Error correction is the lowest: an explorer link then takes 37 modules a side, near 0.4 mm each as printed.
 */
export const QrCode = ({ value, size }: { value: string; size: number }) => {
  const { data, size: modules } = encode(value, { ecc: 'L', border: 0 })
  let d = ''
  for (let y = 0; y < modules; y++) {
    for (let x = 0; x < modules; x++) {
      if (!data[y][x]) continue
      const from = x
      while (data[y][x + 1]) x++
      const width = x - from + 1
      d += `M${from} ${y}h${width}v1h-${width}z`
    }
  }
  return (
    <Svg viewBox={`0 0 ${modules} ${modules}`} style={{ width: size, height: size }}>
      <Path d={d} fill={INK} />
    </Svg>
  )
}
