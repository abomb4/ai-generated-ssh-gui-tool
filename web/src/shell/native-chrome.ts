// 关闭 WebView 的浏览器默认行为，让外壳像原生窗口而不是网页。
// Ref: TASK-0004 / DD-0001 4.3.1（外壳）、4.3.7；S6 接入动作注册表后由自定义右键菜单替换
//
// 拦三件事：
// 1. 右键菜单——WebView2 自带「复制/检查/打印」那一套，桌面程序不该出现；
// 2. Ctrl + 滚轮缩放——界面缩放走 `ui.zoom`（S9），不能被浏览器缩放抢走；
// 3. 文件拖入导航——不拦的话把文件拖进窗口会让 WebView 直接跳转打开它。
//
// 未覆盖：F5 / Ctrl+R 这类 WebView2 浏览器级快捷键由平台层处理，Tauri 2.12 未透出
// 对应开关，随 S9 的平台能力一并收敛，届时要加 webview2-com 依赖。

const SUPPRESSED_DRAG_EVENTS = ['dragover', 'drop'] as const;

/** 安装全局拦截；返回卸载函数，便于测试与热重载。 */
export function installNativeChrome(): () => void {
  const handleContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };
  const handleWheel = (event: WheelEvent): void => {
    if (event.ctrlKey) {
      event.preventDefault();
    }
  };
  const handleDrag = (event: DragEvent): void => {
    event.preventDefault();
  };

  document.addEventListener('contextmenu', handleContextMenu);
  document.addEventListener('wheel', handleWheel, { passive: false });
  for (const name of SUPPRESSED_DRAG_EVENTS) {
    document.addEventListener(name, handleDrag);
  }

  return () => {
    document.removeEventListener('contextmenu', handleContextMenu);
    document.removeEventListener('wheel', handleWheel);
    for (const name of SUPPRESSED_DRAG_EVENTS) {
      document.removeEventListener(name, handleDrag);
    }
  };
}
