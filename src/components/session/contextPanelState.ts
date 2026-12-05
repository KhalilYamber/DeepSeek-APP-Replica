import { create } from 'zustand'

type ContextPanelState = {
  /** 当前打开详情面板的会话；null 表示关闭 */
  sessionId: string | null
  open: (sessionId: string) => void
  close: () => void
}

export const useContextPanel = create<ContextPanelState>((set) => ({
  sessionId: null,
  open: (sessionId) => set({ sessionId }),
  close: () => set({ sessionId: null }),
}))
