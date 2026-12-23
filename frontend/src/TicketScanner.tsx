import { useState, useRef, useEffect, useCallback } from 'react'
import { PublicKey } from '@solana/web3.js'
import jsQR from 'jsqr'

export default function TicketScanner({
  onScan,
}: {
  onScan: (address: string) => void
}) {
  const [camera, setCamera] = useState(false)
  const [status, setStatus] = useState('')
  const video = useRef<HTMLVideoElement>(null)

  const handleScan = useCallback((value: string) => {
    try {
      let address = value.trim()

      if (address.startsWith('https://')) {
        const url = new URL(address)
        if (url.hostname !== 'explorer.solana.com') {
          throw new Error('Invalid QR')
        }
        address = url.pathname.split('/')[2] || ''
      }

      const key = new PublicKey(address).toBase58()
      onScan(key)
      setStatus('QR-код распознан. Проверьте статус билета.')
    } catch {
      setStatus('QR-код не содержит корректный адрес билета.')
    }

    setCamera(false)
  }, [onScan])

  useEffect(() => {
    if (!camera) return

    let stopped = false
    let stream: MediaStream | undefined
    let timer = 0

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })

        if (stopped || !video.current) {
          stream.getTracks().forEach(track => track.stop())
          return
        }

        const element = video.current
        element.srcObject = stream
        await element.play()

        if (stopped) return

        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d', {
          willReadFrequently: true,
        })

        if (!ctx) throw new Error('Canvas')

        function scan() {
          if (stopped || !ctx) return

          if (element.videoWidth && element.videoHeight) {
            const scale = Math.min(1, 720 / element.videoWidth)
            canvas.width = Math.round(element.videoWidth * scale)
            canvas.height = Math.round(element.videoHeight * scale)

            ctx.drawImage(element, 0, 0, canvas.width, canvas.height)

            const image = ctx.getImageData(
              0, 0, canvas.width, canvas.height
            )

            const result = jsQR(
              image.data, image.width, image.height
            )

            if (result) {
              handleScan(result.data)
              return
            }
          }

          timer = window.setTimeout(scan, 200)
        }

        setStatus('Наведите камеру на QR-код билета.')
        scan()
      } catch {
        if (!stopped) {
          setStatus('Камера недоступна. Загрузите фото QR-кода.')
          setCamera(false)
        }
      }
    }

    void start()

    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach(track => track.stop())
    }
  }, [camera, handleScan])

  async function scanImage(file: File) {
    setCamera(false)

    try {
      const image = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      const scale = Math.min(1, 1800 / Math.max(image.width, image.height))

      canvas.width = Math.round(image.width * scale)
      canvas.height = Math.round(image.height * scale)

      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas')

      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      image.close()

      const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const result = jsQR(data.data, data.width, data.height)

      if (result) {
        handleScan(result.data)
      } else {
        setStatus('QR-код не найден. Попробуйте другое изображение.')
      }
    } catch {
      setStatus('Не удалось прочитать изображение.')
    }
  }

  return (
    <div className="qr-scanner">
      <h3>Сканирование билета</h3>

      <div className="qr-controls">
        <button
          type="button"
          className="primary"
          onClick={() => setCamera(!camera)}
        >
          {camera ? 'Закрыть камеру' : 'Открыть камеру'}
        </button>

        <label className="qr-upload">
          Загрузить фото QR
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={e => {
              const file = e.target.files?.[0]
              if (file) void scanImage(file)
              e.target.value = ''
            }}
          />
        </label>
      </div>

      {camera && (
        <video ref={video} autoPlay playsInline muted />
      )}

      {status && <p role="status">{status}</p>}
    </div>
  )
}
