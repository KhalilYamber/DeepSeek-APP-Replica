import { create } from 'zustand'
import { cancelCompaction, useChatStore } from '../../services/chat/store.js'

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

/** X / Esc / 外层点击与 Android 返回键共用这一个关闭入口；正在生成摘要时一并取消 */
export const closeContextPanel = () => {
  const { sessionId, close } = useContextPanel.getState()
  if (sessionId !== null && useChatStore.getState().compacting[sessionId]) {
    cancelCompaction(sessionId)
  }
  close()
}
