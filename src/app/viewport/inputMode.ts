/**
 * 回车该发送还是换行——纯判据，单独放一份给测试用。
 *
 * 规则只有一条：**手指输入的设备没有 Shift 键，回车只能是换行**。
 * 「手指输入」由两个信号合成：窄屏/矮屏（布局判据）与大屏触屏（指针判据）。
 * 两者都不能单独用：只判布局，iPad 横屏走桌面布局就会把回车当发送；只判指针，
 * 窄窗口里的鼠标用户会失去回车发送。
 */
export const enterSendsFor = (mobile: boolean, touchFirst: boolean) => !mobile && !touchFirst

/**
 * 是不是 Apple 触屏设备（iPhone / iPad，含 iPad 的「桌面布局」）。
 *
 * 只给一处用：输入框在 mousedown 里 preventDefault + 手动 focus，本来是躲 Safari
 * 「点输入框整页滚过去」的毛病。Android 不需要这段，而且手动聚焦会绕过原生聚焦路径，
 * 所以只在 Apple 触屏上执行，其余交回浏览器。
 */
export const isAppleTouchDevice = (
  vendor: string,
  platform: string,
  maxTouchPoints: number
): boolean =>
  // iOS 上所有浏览器（含微信、夸克）都跑 WebKit，vendor 恒为 Apple；
  // 不嗅 UA 版本。iPad 的桌面布局还要靠「MacIntel + 有触摸点」这一条。
  /Apple/i.test(vendor) || (platform === 'MacIntel' && maxTouchPoints > 1)
