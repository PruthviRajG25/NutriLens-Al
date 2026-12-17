import { BrowserMultiFormatReader } from '@zxing/browser'
import { BarcodeFormat, DecodeHintType } from '@zxing/library'
import {
  AlertCircle,
  Camera,
  ImageUp,
  Loader2,
  RefreshCw,
  ScanText,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { lookupBarcodeFromImage } from '../../services/nutriDataService'
import type { LabelScan } from '../../types/api'

interface BarcodeScannerModalProps {
  onDetected: (barcode: string) => void
  onScanResolved?: (scan: LabelScan) => void
  onClose: () => void
}

function createConfiguredReader(): BrowserMultiFormatReader {
  const hints = new Map<DecodeHintType, unknown>()
  hints.set(DecodeHintType.TRY_HARDER, true)
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.ITF,
    BarcodeFormat.QR_CODE,
    BarcodeFormat.DATA_MATRIX,
  ])
  return new BrowserMultiFormatReader(hints)
}

function drawRotatedToCanvas(
  source: HTMLVideoElement | HTMLImageElement,
  srcW: number,
  srcH: number,
  angleDeg: 0 | 90 | 270,
  cropCenterStrip: boolean,
  highContrast: boolean,
): HTMLCanvasElement {
  const sx = cropCenterStrip ? Math.floor(srcW * 0.15) : 0
  const sy = cropCenterStrip ? Math.floor(srcH * 0.2) : 0
  const sw = cropCenterStrip ? Math.max(1, Math.floor(srcW * 0.7)) : srcW
  const sh = cropCenterStrip ? Math.max(1, Math.floor(srcH * 0.6)) : srcH

  const canvas = document.createElement('canvas')
  if (angleDeg === 90 || angleDeg === 270) {
    canvas.width = sh
    canvas.height = sw
  } else {
    canvas.width = sw
    canvas.height = sh
  }

  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  if (highContrast) {
    ctx.filter = 'grayscale(100%) contrast(175%)'
  }

  ctx.save()
  if (angleDeg === 90) {
    ctx.translate(canvas.width, 0)
    ctx.rotate(Math.PI / 2)
  } else if (angleDeg === 270) {
    ctx.translate(0, canvas.height)
    ctx.rotate(-Math.PI / 2)
  }
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh)
  ctx.restore()
  return canvas
}

function tryDecodeMultiOrientation(
  reader: BrowserMultiFormatReader,
  source: HTMLVideoElement | HTMLImageElement,
  srcW: number,
  srcH: number,
): string | null {
  // Pass 1: horizontal (0°), vertical (90°), inverted vertical (270°)
  // Pass 2: curved-surface center-strip with high-contrast boost (0° & 90°)
  const attempts: Array<{
    angle: 0 | 90 | 270
    crop: boolean
    contrast: boolean
  }> = [
    { angle: 0, crop: false, contrast: false },
    { angle: 90, crop: false, contrast: false },
    { angle: 270, crop: false, contrast: false },
    { angle: 0, crop: true, contrast: true },
    { angle: 90, crop: true, contrast: true },
  ]

  for (const { angle, crop, contrast } of attempts) {
    try {
      const canvas = drawRotatedToCanvas(
        source,
        srcW,
        srcH,
        angle,
        crop,
        contrast,
      )
      const result = reader.decodeFromCanvas(canvas)
      const code = result.getText().trim()
      if (/^\d{8,14}$/.test(code)) {
        return code
      }
    } catch {
      // Continue trying next orientation/pass
    }
  }
  return null
}

export function BarcodeScannerModal({
  onDetected,
  onScanResolved,
  onClose,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [cameraReady, setCameraReady] = useState(false)
  const [ocrBusy, setOcrBusy] = useState(false)
  const [retryTick, setRetryTick] = useState(0)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | undefined>(
    undefined,
  )

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    let timerId: number | undefined
    const reader = createConfiguredReader()

    async function startCamera() {
      if (!videoRef.current) return
      setCameraError(null)
      setCameraReady(false)
      stopStream()

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Live camera is not supported in this browser. Upload a barcode image below or type the digits manually.',
        )
        return
      }

      try {
        const list = await BrowserMultiFormatReader.listVideoInputDevices()
        if (!cancelled) {
          setDevices(list)
        }

        const deviceToUse = selectedDeviceId ?? list[0]?.deviceId
        const constraints: MediaStreamConstraints = {
          video: deviceToUse
            ? {
                deviceId: { exact: deviceToUse },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              }
            : {
                facingMode: { ideal: 'environment' },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
          audio: false,
        }

        const stream = await navigator.mediaDevices.getUserMedia(constraints)
        if (cancelled) {
          for (const t of stream.getTracks()) t.stop()
          return
        }

        streamRef.current = stream
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        await video.play()
        setCameraReady(true)

        const scanTick = () => {
          if (cancelled) return
          if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
            const found = tryDecodeMultiOrientation(
              reader,
              video,
              video.videoWidth,
              video.videoHeight,
            )
            if (found) {
              cancelled = true
              stopStream()
              onDetected(found)
              return
            }
          }
          timerId = window.setTimeout(scanTick, 160)
        }
        timerId = window.setTimeout(scanTick, 200)
      } catch (err) {
        if (!cancelled) {
          const name = err instanceof DOMException ? err.name : ''
          if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
            setCameraError(
              'Camera permission was denied or requires a page reload. Allow camera access and click Retry Camera, or upload a barcode image below.',
            )
          } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
            setCameraError(
              'No camera device was detected on this system. Upload a barcode photo below instead.',
            )
          } else if (name === 'NotReadableError' || name === 'TrackStartError') {
            setCameraError(
              'Camera is currently in use by another app or tab. Close the other camera stream and click Retry Camera.',
            )
          } else {
            setCameraError(
              'Camera access was unavailable or denied. You can upload a barcode photo or enter the barcode digits manually.',
            )
          }
        }
      }
    }

    void startCamera()
    return () => {
      cancelled = true
      if (timerId !== undefined) window.clearTimeout(timerId)
      stopStream()
    }
  }, [onDetected, retryTick, selectedDeviceId, stopStream])

  async function handleCaptureSerialOcr() {
    const video = videoRef.current
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return

    setCameraError(null)
    setOcrBusy(true)
    try {
      const canvas = drawRotatedToCanvas(
        video,
        video.videoWidth,
        video.videoHeight,
        0,
        false,
        false,
      )
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png'),
      )
      if (!blob) throw new Error('Could not capture camera frame.')

      const scan = await lookupBarcodeFromImage(blob)
      stopStream()
      if (onScanResolved) {
        onScanResolved(scan)
      } else if (scan.barcode) {
        onDetected(scan.barcode)
      }
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Could not read serial digits from camera frame. Move closer or try better lighting.',
      )
    } finally {
      setOcrBusy(false)
    }
  }

  async function handleBarcodeImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setCameraError(null)
    setOcrBusy(true)
    const objectUrl = URL.createObjectURL(file)
    try {
      const img = new Image()
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = () => reject(new Error('Could not load image.'))
        img.src = objectUrl
      })

      const reader = createConfiguredReader()
      const decoded = tryDecodeMultiOrientation(
        reader,
        img,
        img.naturalWidth,
        img.naturalHeight,
      )
      if (decoded) {
        stopStream()
        onDetected(decoded)
        return
      }

      // Fallback for curved/glary barcodes: OCR the printed 8-14 digit serial number
      const scan = await lookupBarcodeFromImage(file)
      stopStream()
      if (onScanResolved) {
        onScanResolved(scan)
      } else if (scan.barcode) {
        onDetected(scan.barcode)
      }
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Could not detect a barcode or serial digits in that image. Try a sharper photo or type the digits.',
      )
    } finally {
      URL.revokeObjectURL(objectUrl)
      setOcrBusy(false)
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan food barcode"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#071422]/75 p-4 pt-8 backdrop-blur-xs sm:pt-14"
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-brand-green" />
            <h3 className="text-sm font-semibold text-navy-900">
              Scan Product Barcode
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close barcode scanner"
            className="rounded-lg p-1 text-ink-muted hover:bg-surface hover:text-navy-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div className="relative overflow-hidden rounded-xl border border-border bg-[#071422]">
            <video
              ref={videoRef}
              onLoadedData={() => setCameraReady(true)}
              className="h-56 w-full object-cover"
              muted
              playsInline
            />
            {!cameraReady && !cameraError ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#071422] text-xs text-slate-300">
                <Loader2 className="h-6 w-6 animate-spin text-brand-green" />
                <span>Starting camera preview...</span>
              </div>
            ) : null}
          </div>

          {devices.length > 1 ? (
            <div className="flex items-center gap-2">
              <label
                htmlFor="barcode-camera-select"
                className="text-xs font-medium text-ink-muted"
              >
                Camera:
              </label>
              <select
                id="barcode-camera-select"
                value={selectedDeviceId ?? devices[0]?.deviceId ?? ''}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                className="flex-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-sky-accent focus:outline-none"
              >
                {devices.map((d, idx) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {cameraReady ? (
            <button
              type="button"
              disabled={ocrBusy}
              onClick={() => void handleCaptureSerialOcr()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-500/20 disabled:opacity-60 dark:text-emerald-300"
            >
              {ocrBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ScanText className="h-3.5 w-3.5" />
              )}
              <span>
                {ocrBusy
                  ? 'Reading serial digits...'
                  : 'Curved Surface? Read Serial Number'}
              </span>
            </button>
          ) : null}

          {cameraError ? (
            <div className="space-y-2">
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{cameraError}</span>
              </div>
              <button
                type="button"
                onClick={() => setRetryTick((t) => t + 1)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-navy-900 hover:bg-sky-soft"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry Camera</span>
              </button>
            </div>
          ) : (
            <p className="text-center text-xs text-ink-muted">
              Supports horizontal &amp; vertical barcodes (0°/90°/270°). For
              curved bottles, align the digits in the center or tap{' '}
              <strong>Read Serial Number</strong>.
            </p>
          )}

          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-medium text-navy-900 hover:bg-sky-soft">
            <ImageUp className="h-4 w-4 text-sky-accent dark:text-sky-300" />
            <span>
              {ocrBusy
                ? 'Scanning image...'
                : 'Or Decode Barcode / Serial from Image File'}
            </span>
            <input
              type="file"
              accept="image/*"
              disabled={ocrBusy}
              onChange={(e) => void handleBarcodeImage(e)}
              className="sr-only"
            />
          </label>
        </div>
      </div>
    </div>,
    document.body,
  )
}
