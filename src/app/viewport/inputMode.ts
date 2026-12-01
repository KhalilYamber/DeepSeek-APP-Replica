/**
 * 回车该发送还是换行——纯判据，单独放一份给测试用。
 *
 * 规则只有一条：**手指输入的设备没有 Shift 键，回车只能是换行**。
 * 「手指输入」由两个信号合成：窄屏/矮屏（布局判据）与大屏触屏（指针判据）。
 * 两者都不能单独用：只判布局，iPad 横屏走桌面布局就会把回车当发送；只判指针，
 * 窄窗口里的鼠标用户会失去回车发送。
 */
export const enterSendsFor = (mobile: boolean, touchFirst: boolean) => !mobile && !touchFirst
