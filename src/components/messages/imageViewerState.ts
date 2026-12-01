import { create } from 'zustand'

/** 正在看的那张图：url 是消息里那个 blob 地址，name 用来做无障碍标签与标题 */
export type ViewedImage = { url: string; name: string }

type ImageViewerState = { image: ViewedImage | null }

/** 全屏看图：同一时间只有一张，仿 toastState 的写法（状态在 store，渲染在单一的 <ImageViewer />） */
export const useImageViewer = create<ImageViewerState>(() => ({ image: null }))

export const openImage = (image: ViewedImage) => useImageViewer.setState({ image })

export const closeImage = () => useImageViewer.setState({ image: null })
