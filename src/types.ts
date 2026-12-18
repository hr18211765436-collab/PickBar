export type BackendKind = 'doubao' | 'open_ai_compatible'
export type DoubaoTransport = 'auto' | 'pure_http_only' | 'on_demand_web_view'

export interface OpenAiConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export type Account={id:string;provider:string;baseUrl:string;hasKey:boolean;key?:string}
export type Probe={ok:boolean;msg:string;ms:number;at:number}
export type Profile = {account:string;thinking:boolean;nonstream:boolean;id:string;name:string;vision:boolean;api:OpenAiConfig}
export type Center = {
  unified:boolean
  order:string[]
  disabled:string[]
  accounts:Account[]
  probes:Record<string,Probe>
  selectionLayout?:string[]
  captureSettings?:Partial<import('./lib/capture').Options>
  captureLayout?:string[]
  captureActions?:string[]|null
  profiles:Profile[]
  defaultModel:string
  routes:Record<string,string>
  prompts:Record<string,string>
  legacyVision:boolean
  record:boolean
  days:number
}
export interface AppConfig {
  center:Center
  enabled: boolean
  backend: BackendKind
  doubaoTransport: DoubaoTransport
  defaultTargetLang: string
  theme: 'system' | 'light' | 'dark'
  shortcut: string
  captureShortcut: string
  inputShortcut: string
  askShortcut: string
  ttsVoice: string
  autoLaunch: boolean
  enabledActions: string[]
  excludedApps: string[]
  openai: OpenAiConfig
}

export interface HistoryItem {
  id: string
  createdAt: number
  mode: 'text' | 'input' | 'vision' | string
  action: string
  sourceText: string
  resultText: string
  targetLang: string
  starred: boolean
}

export interface UpdateCheckResult {
  currentVersion: string
  latestVersion: string
  hasUpdate: boolean
  releaseUrl: string
  notes: string
}

export interface ScreenCaptureSession {
  scene?:import('./lib/capture').Scene
  originX: number
  originY: number
  width: number
  height: number
  previewUrl: string
}

export interface DoubaoStatus {
  loggedIn: boolean
  cookieCount: number
  loginWindowOpen: boolean
  workerWindowAlive: boolean
  lastChannel: string
  updatedAt: number
}

export interface QrLoginEvent {
  stage: 'idle' | 'loading' | 'ready' | 'scanned' | 'expired' | 'captcha' | 'success' | 'error'
  dataUrl?: string | null
  hint: string
}

export interface SelectionPayload {
  text: string
  x: number
  y: number
  editable: boolean
  appName: string
}

export interface ResultOpenPayload {
  requestId: string
  mode?: 'text' | 'input' | 'vision'
  action: string
  text: string
  targetLang: string
  editable: boolean
  isWord: boolean
  imageDataUrl?: string | null
}

export interface StreamEventPayload {
  requestId: string
  kind: 'start' | 'delta' | 'done' | 'error' | 'status'
  text?: string | null
  channel?: string | null
  conversationId?: string | null
  errorCode?: string | null
  error?: string | null
}

export interface PlatformInfo {
  os: string
  arch: string
  accessibilityTrusted: boolean
  version: string
}

export interface ActionMeta {
  id: string
  label: string
  shortLabel: string
}

export const DEFAULT_SELECTION_ACTIONS = ['translate','explain','ask','speak','copy']
export const ALL_ACTIONS: ActionMeta[] = [
  { id: 'translate', label: '翻译', shortLabel: '翻译' },
  { id: 'explain', label: '解释', shortLabel: '解释' },
  { id: 'ask', label: '引用', shortLabel: '引用' },
  { id: 'summarize', label: '总结', shortLabel: '总结' },
  { id: 'search', label: '搜索', shortLabel: '搜索' },
  { id: 'polish', label: '润色', shortLabel: '润色' },
  { id: 'speak', label: '朗读', shortLabel: '朗读' },
  { id: 'copy', label: '复制', shortLabel: '复制' }
]

export const TARGET_LANGUAGES = [
  { code: 'auto', label: '自动中英' },
  { code: 'zh', label: '简体中文' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' }
]

export const TTS_VOICES = [
  { id: 'auto', label: '智能中英（女声 · 推荐）' },
  { id: 'taozi', label: '豆包桃子（温柔女声）' },
  { id: 'shuangkuai', label: '豆包爽快（干练女声）' },
  { id: 'tianmei', label: '豆包甜美（清甜女声）' },
  { id: 'qingche', label: '豆包清澈（播音女声）' },
  { id: 'yangguang', label: '豆包阳光（清爽男声）' },
  { id: 'chenwen', label: '豆包沉稳（磁性男声）' },
  { id: 'en_male', label: '英文男声（Adam · 英文专用）' }
]

export function applyResolvedTheme(resolved: string) {
  const root = document.documentElement
  root.dataset.theme = resolved === 'dark' ? 'dark' : 'light'
}

export function applyTheme(theme: string) {
  if (theme === 'light' || theme === 'dark') {
    applyResolvedTheme(theme)
    return
  }
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
  applyResolvedTheme(prefersDark ? 'dark' : 'light')
}
