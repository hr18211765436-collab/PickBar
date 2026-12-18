import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { Annotation } from '../components/Annotation'
import { applyResolvedTheme } from '../types'
import { AppConfig, ScreenCaptureSession } from '../types'

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export function CaptureView() {
  const [order,setOrder]=useState<string[]|null>()
  const [session, setSession] = useState<ScreenCaptureSession | null>(null)
  const [dragging, setDragging] = useState(false)
  const [rect, setRect] = useState<Rect | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const startRef = useRef<{ x: number; y: number } | null>(null)
  const [error,setError]=useState("")
  const image=useRef<HTMLImageElement>(null)
  const shownRef = useRef(false)

  const revealWindowOnce = () => {
    if (shownRef.current) return
    shownRef.current = true
    void invoke('show_capture_window')
  }

  useEffect(() => {
    document.body.className = 'view-capture'
    void invoke<string>('get_effective_theme').then(applyResolvedTheme)
    void invoke<AppConfig>('get_config').then(cfg=>setOrder(cfg.center?.captureActions))
    invoke<ScreenCaptureSession | null>('get_capture_session').then((sess) => {
      if (!sess) {
        void invoke('cancel_screen_capture')
        return
      }
      setSession(sess)
    })

    // Safety net: ensure overlay becomes visible even if img load fires early
    const fallbackTimer = setTimeout(revealWindowOnce, 220)

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault()
        void invoke('cancel_screen_capture')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(fallbackTimer)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const submitAction = async (action:string,composite:string) => {
    if (!session || !rect || submitting) return
    setSubmitting(true)
    try {
      await invoke('submit_screen_capture', {
        composite,action,
        anchorX:session.originX+Math.round((rect.x+rect.w/2)*session.width/innerWidth),
        anchorY:session.originY+Math.round((rect.y+rect.h)*session.height/innerHeight)
      })
    } catch(e) {setError(String(e));setSubmitting(false)}
  }

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button === 2) {
      e.preventDefault()
      void invoke('cancel_screen_capture')
      return
    }
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('.editor-area')) return
    setRect(null);setError('')

    startRef.current = { x: e.clientX, y: e.clientY }
    setDragging(true)
    setRect({ x: e.clientX, y: e.clientY, w: 0, h: 0 })
  }

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragging || !startRef.current) return
    const sx = startRef.current.x
    const sy = startRef.current.y
    const x = Math.min(sx, e.clientX)
    const y = Math.min(sy, e.clientY)
    const w = Math.abs(e.clientX - sx)
    const h = Math.abs(e.clientY - sy)
    setRect({ x, y, w, h })
  }

  const handleMouseUp = () => {
    if (!dragging) return
    setDragging(false)
    if (rect && (rect.w < 8 || rect.h < 8)) {
      setRect(null)
    }
  }

  const hasSelection = Boolean(rect && rect.w >= 8 && rect.h >= 8)

  return (
    <div
      className="capture-overlay"
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onContextMenu={(e) => {
        e.preventDefault()
        void invoke('cancel_screen_capture')
      }}
    >
      {session && (
        <img
          ref={image} crossOrigin="anonymous" src={session.previewUrl}
          onError={()=>setError('无法载入截图，请按 Esc 后重试')}
          alt=""
          className="capture-bg"
          draggable={false}
          onLoad={revealWindowOnce}
        />
      )}

      {!hasSelection && <div className="capture-dim-full" />}

      {!hasSelection && (
        <div className="capture-guide-pill">
          拖拽框选图片或文字区域 · 标注、提问、翻译或提取文字 · 右键或 Esc 取消
        </div>
      )}

      {rect && (rect.w > 1 || rect.h > 1) && (
        <div
          className="capture-marquee"
          style={{
            left: rect.x,
            top: rect.y,
            width: rect.w,
            height: rect.h
          }}

        >
          <div className="capture-size-badge">
            {Math.round(rect.w)} × {Math.round(rect.h)}
          </div>
        </div>
      )}

      {hasSelection && rect && !dragging && image.current && (
        <Annotation order={order} rect={rect} image={image.current} disabled={submitting}
          onSubmit={submitAction} onCancel={()=>void invoke('cancel_screen_capture')} />
      )}
      {error && <div className="capture-guide-pill">{error}</div>}
    </div>
  )
}
