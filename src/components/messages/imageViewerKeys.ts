/**
 * 看图浮层的键盘策略。
 *
 * 为什么单独抽出来：浮层是 role="dialog" + aria-modal，但遮罩后面的应用仍然在 DOM 里。
 * 不拦 Tab，焦点会跑出黑底、落到背后的控件上——下一次回车就点到了看不见的按钮
 * （比如发送）。2026-12-01 的桌面档探针就是这么抓到它的：按一下 Tab，activeElement 变成 BODY。
 *
 * 抽成纯函数是为了能钉住「拦哪几个键、拦了做什么」，组件里只剩接线。
 */
export type ViewerKeyAction = 'close' | 'trap-focus' | 'ignore'

export const viewerKeyAction = (key: string): ViewerKeyAction => {
  if (key === 'Escape') {
    return 'close'
  }
  return key === 'Tab' ? 'trap-focus' : 'ignore'
}
