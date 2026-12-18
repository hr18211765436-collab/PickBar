import { useEffect, useMemo, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { GripVertical, MessageSquareText, AlignLeft, Copy, Languages, Lightbulb, Search, Sparkles, Volume2, X } from 'lucide-react'
import { speakText, stopSpeaking } from '../lib/speech'
import { DEFAULT_SELECTION_ACTIONS, ALL_ACTIONS, AppConfig, SelectionPayload, applyResolvedTheme } from '../types'

export const ACTION_ICON: Record<string, JSX.Element> = {
  ask: <MessageSquareText size={16} />,
  translate: <Languages size={14} />,
  explain: <Lightbulb size={14} />,
  summarize: <AlignLeft size={14} />,
  search: <Search size={14} />,
  polish: <Sparkles size={14} />,
  speak: <Volume2 size={14} />,
  copy: <Copy size={14} />
}

export function ToolbarView() {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [selection, setSelection] = useState<SelectionPayload | null>(null)
  const [speaking, setSpeaking] = useState(false)

  useEffect(() => {
    document.body.className = 'view-transparent'
    invoke<AppConfig>('get_config').then(setConfig)
    invoke<string>('get_effective_theme').then(applyResolvedTheme)
    invoke<SelectionPayload | null>('get_latest_selection').then((sel) => {
      if (sel) setSelection(sel)
    })

    const unSel = listen<SelectionPayload>('toolbar:selection', (ev) => {
      setSelection(ev.payload)
    })
    const unCfg = listen<AppConfig>('config:changed', (ev) => {
      setConfig(ev.payload)
    })
    const unTheme = listen<string>('theme:resolved', (ev) => {
      applyResolvedTheme(ev.payload)
    })

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void invoke('hide_toolbar_window')
      }
    }
    window.addEventListener('keydown', onKey)

    return () => {
      unSel.then((f) => f())
      unCfg.then((f) => f())
      unTheme.then((f) => f())
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const actions = useMemo(() => {
    const enabled = config?.enabledActions ?? DEFAULT_SELECTION_ACTIONS
    return enabled.flatMap(id=>ALL_ACTIONS.filter(action=>action.id===id))
  }, [config])

  const handleAction = async (actionId: string) => {
    if (!selection?.text) return
    if (actionId === 'speak') {
      if (speaking) {
        stopSpeaking()
        setSpeaking(false)
      } else {
        speakText(selection.text, {
          onLoading: () => setSpeaking(true),
          onStart: () => setSpeaking(true),
          onEnd: () => setSpeaking(false)
        })
      }
      return
    }
    await invoke('trigger_toolbar_action', {
      req: {
        action: actionId,
        text: selection.text,
        editable: selection.editable
      }
    })
  }

  return (
    <div className="toolbar-shell">
      <div className="toolbar-pill" role="toolbar" aria-label="即问工具栏">
        <button type="button" className="selection-grip" title="拖动工具栏" aria-label="拖动工具栏"
          onMouseDown={e=>{
            e.preventDefault()
            if(e.button===0)void getCurrentWindow().startDragging()
          }}>
          <GripVertical size={15}/>
        </button>
        {actions.map((act, idx) => {
          const isFeatured =
            (selection?.editable && act.id === 'polish') ||
            (!selection?.editable && idx === 0 && act.id === 'translate')
          return (
            <button
              key={act.id}
              type="button"
              className={`toolbar-btn ${isFeatured ? 'featured' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void handleAction(act.id)}
              aria-label={act.label} title={act.label}
            >
              {ACTION_ICON[act.id]}<span>{act.label}</span>
            </button>
          )
        })}
        <span className="toolbar-divider" />
        <button
          type="button"
          className="toolbar-close"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void invoke('hide_toolbar_window')}
          title="关闭"
        >
          <X size={13} />
        </button>
      </div>
    </div>
  )
}
