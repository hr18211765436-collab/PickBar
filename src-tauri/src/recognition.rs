//! Capture-local physical rectangles. No window titles, accessible names or text.
use crate::AppState;
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{AppHandle, State};

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct Rect {
    x: i32,
    y: i32,
    w: i32,
    h: i32,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Window {
    rect: Rect,
    children: Vec<Rect>,
    owner: Option<Rect>,
    #[serde(skip)]
    handle: isize,
    #[serde(skip)]
    pid: u32,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Scene {
    #[serde(skip)]
    foreground: isize,
    screens: Vec<Rect>,
    windows: Vec<Window>,
    cursor: Option<(i32, i32)>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    initial: Option<(usize, Vec<Element>)>,
    previous: Option<Rect>,
    #[serde(skip)]
    layout: Vec<(i32, i32, u32, u32, u64)>,
}
static LAST: Mutex<Option<(Vec<(i32, i32, u32, u32, u64)>, Rect)>> = Mutex::new(None);

pub fn snapshot(app: &AppHandle, ox: i32, oy: i32, enabled: bool) -> Scene {
    let mut scene = Scene::default();
    for m in app.available_monitors().unwrap_or_default() {
        let (p, s) = (m.position(), m.size());
        scene
            .layout
            .push((p.x, p.y, s.width, s.height, m.scale_factor().to_bits()));
        scene.screens.push(Rect {
            x: p.x - ox,
            y: p.y - oy,
            w: s.width as i32,
            h: s.height as i32,
        });
    }
    scene.layout.sort();
    let mut last = LAST.lock().unwrap();
    if let Some((layout, r)) = &*last {
        if *layout == scene.layout {
            scene.previous = Some(r.clone())
        } else {
            *last = None
        }
    }
    drop(last);
    #[cfg(windows)]
    native::collect(&mut scene, ox, oy, enabled);
    scene
}

#[tauri::command]
pub fn remember_crop(state: State<'_, AppState>, rect: Rect, session: String) {
    let lock = state.active_capture.lock().unwrap();
    if let Some(s) = lock.as_ref() {
        if s.preview_url == session
            && rect.w > 0
            && rect.h > 0
            && rect.x >= 0
            && rect.y >= 0
            && rect.x.saturating_add(rect.w) <= s.width as i32
            && rect.y.saturating_add(rect.h) <= s.height as i32
        {
            *LAST.lock().unwrap() = Some((s.scene.layout.clone(), rect));
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Element {
    #[serde(flatten)]
    rect: Rect,
    control: bool,
    // Only the role is exposed. Never request UIA names or text values.
    label: bool,
}

// Start Chromium's lazy accessibility provider while WebView2 opens the overlay.
// Never hold the capture lock during an external provider call.
#[cfg(windows)]
pub fn prefetch(app: AppHandle, session: String) {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let (index, handle, pid, x, y, ox, oy) = {
            let guard = state.active_capture.lock().unwrap();
            let Some(s) = guard.as_ref().filter(|s| s.preview_url == session) else {
                return;
            };
            let Some((x, y)) = s.scene.cursor else { return };
            let Some((index, w)) = s.scene.windows.iter().enumerate().find(|(_, w)| {
                let r = &w.rect;
                x >= r.x && y >= r.y && x < r.x.saturating_add(r.w) && y < r.y.saturating_add(r.h)
            }) else {
                return;
            };
            (index, w.handle, w.pid, x, y, s.origin_x, s.origin_y)
        };
        let hits = native::inspect(handle, pid, x, y, ox, oy);
        let mut guard = state.active_capture.lock().unwrap();
        if let Some(s) = guard.as_mut().filter(|s| s.preview_url == session) {
            s.scene.initial = Some((index, hits));
        }
    });
}

#[tauri::command]
pub async fn inspect_capture(
    app: AppHandle,
    session: String,
    index: usize,
    x: i32,
    y: i32,
) -> Vec<Element> {
    #[cfg(windows)]
    {
        use tauri::Manager;
        let state = app.state::<AppState>();
        let (hwnd, pid, ox, oy) = {
            let lock = state.active_capture.lock().unwrap();
            let Some(s) = lock.as_ref().filter(|s| s.preview_url == session) else {
                return vec![];
            };
            let Some(w) = s.scene.windows.get(index) else {
                return vec![];
            };
            (w.handle, w.pid, s.origin_x, s.origin_y)
        };
        return tauri::async_runtime::spawn_blocking(move || {
            native::inspect(hwnd, pid, x, y, ox, oy)
        })
        .await
        .unwrap_or_default();
    }
    #[cfg(not(windows))]
    vec![]
}

#[cfg(windows)]
#[allow(non_upper_case_globals)]
mod native {
    use super::*;
    use windows::{
        core::Interface,
        Win32::{
            Foundation::{BOOL, HWND, LPARAM, POINT, RECT},
            System::Com::*,
            UI::{Accessibility::*, WindowsAndMessaging::*},
        },
    };
    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmGetWindowAttribute(
            hwnd: HWND,
            attr: u32,
            value: *mut std::ffi::c_void,
            size: u32,
        ) -> i32;
    }
    unsafe fn attribute<T>(h: HWND, id: u32, v: &mut T) -> bool {
        DwmGetWindowAttribute(h, id, (v as *mut T).cast(), std::mem::size_of::<T>() as u32) >= 0
    }
    fn local(r: RECT, ox: i32, oy: i32) -> Rect {
        Rect {
            x: r.left.saturating_sub(ox),
            y: r.top.saturating_sub(oy),
            w: r.right.saturating_sub(r.left),
            h: r.bottom.saturating_sub(r.top),
        }
    }
    struct Enumeration {
        ox: i32,
        oy: i32,
        roots: Vec<Window>,
        budget: usize,
    }
    unsafe extern "system" fn child(h: HWND, param: LPARAM) -> BOOL {
        let e = &mut *(param.0 as *mut Enumeration);
        if e.budget == 0 {
            return BOOL(0);
        }
        e.budget -= 1;
        let mut r = RECT::default();
        if IsWindowVisible(h).as_bool() && GetWindowRect(h, &mut r).is_ok() {
            let b = local(r, e.ox, e.oy);
            if b.w >= 8 && b.h >= 8 {
                if let Some(root) = e.roots.last_mut() {
                    root.children.push(b)
                }
            }
        }
        BOOL(1)
    }
    unsafe extern "system" fn root(h: HWND, param: LPARAM) -> BOOL {
        let e = &mut *(param.0 as *mut Enumeration);
        if e.roots.len() >= 256 {
            return BOOL(0);
        }
        if !IsWindowVisible(h).as_bool() || IsIconic(h).as_bool() {
            return BOOL(1);
        }
        // Skip transparent click-through overlays and the detached shadows around menus.
        let ex = GetWindowLongPtrW(h, GWL_EXSTYLE) as u32;
        if ex & WS_EX_TRANSPARENT.0 != 0 && ex & WS_EX_LAYERED.0 != 0 {
            return BOOL(1);
        }
        let mut buf = [0u16; 128];
        let n = GetClassNameW(h, &mut buf);
        if String::from_utf16_lossy(&buf[..n as usize]) == "SysShadow" {
            return BOOL(1);
        }
        let mut hidden = 0u32;
        if attribute(h, 14, &mut hidden) && hidden != 0 {
            return BOOL(1);
        }
        let mut r = RECT::default();
        if !attribute(h, 9, &mut r) && GetWindowRect(h, &mut r).is_err() {
            return BOOL(1);
        }
        let rect = local(r, e.ox, e.oy);
        if rect.w < 8 || rect.h < 8 || r.right <= e.ox || r.bottom <= e.oy {
            return BOOL(1);
        }
        let owner = GetWindow(h, GW_OWNER).ok().and_then(|parent| {
            let mut bounds = RECT::default();
            if IsWindowVisible(parent).as_bool()
                && (attribute(parent, 9, &mut bounds) || GetWindowRect(parent, &mut bounds).is_ok())
            {
                Some(local(bounds, e.ox, e.oy))
            } else {
                None
            }
        });
        // Office, native terminal and Explorer clients often exclude borders and title bars.
        let mut client = RECT::default();
        let mut origin = POINT::default();
        let mut children = Vec::new();
        if GetClientRect(h, &mut client).is_ok()
            && windows::Win32::Graphics::Gdi::ClientToScreen(h, &mut origin).as_bool()
        {
            let inner = Rect {
                x: origin.x - e.ox,
                y: origin.y - e.oy,
                w: client.right,
                h: client.bottom,
            };
            if inner.w > 8 && inner.h > 8 && inner != rect {
                children.push(inner);
            }
        }
        let mut pid = 0;
        GetWindowThreadProcessId(h, Some(&mut pid));
        e.roots.push(Window {
            owner,
            rect,
            children,
            pid,
            handle: h.0 as isize,
        });
        if e.budget > 0 {
            let _ = EnumChildWindows(h, Some(child), param);
        }
        BOOL(1)
    }
    pub fn collect(scene: &mut Scene, ox: i32, oy: i32, enabled: bool) {
        unsafe {
            scene.foreground = GetForegroundWindow().0 as isize;
            let mut pt = POINT::default();
            if GetCursorPos(&mut pt).is_ok() {
                scene.cursor = Some((pt.x - ox, pt.y - oy))
            }
            if enabled {
                let mut e = Enumeration {
                    ox,
                    oy,
                    roots: vec![],
                    budget: 2048,
                };
                let _ = EnumWindows(Some(root), LPARAM(&mut e as *mut _ as isize));
                scene.windows = e.roots
            }
        }
    }
    // One bounded traversal of the underlying window, never ElementFromPoint on the overlay.
    pub fn inspect(handle: isize, pid: u32, x: i32, y: i32, ox: i32, oy: i32) -> Vec<Element> {
        let mut out = vec![];
        unsafe {
            let mut now = 0;
            GetWindowThreadProcessId(HWND(handle as _), Some(&mut now));
            if now == 0 || now != pid {
                return out;
            }
            if CoInitializeEx(None, COINIT_MULTITHREADED).is_err() {
                return out;
            }
            let _ = (|| -> windows::core::Result<()> {
                let api: IUIAutomation =
                    CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER)?;
                if let Ok(v) = api.cast::<IUIAutomation2>() {
                    let _ = v.SetTransactionTimeout(120);
                    let _ = v.SetConnectionTimeout(120);
                }
                // FindAllBuildCache with a true search condition still skips non-control
                // ancestors (e.g. HTML paragraphs). Request the actual raw child tree.
                let cache = api.CreateCacheRequest()?;
                cache.AddProperty(UIA_BoundingRectanglePropertyId)?;
                cache.AddProperty(UIA_ControlTypePropertyId)?;
                cache.SetTreeFilter(&api.RawViewCondition()?)?;
                cache.SetTreeScope(TreeScope(TreeScope_Element.0 | TreeScope_Children.0))?;
                let root = api.ElementFromHandle(HWND(handle as _))?;
                let mut stack = vec![(root, 0, 0)];
                let start = std::time::Instant::now();
                // Raw Chromium trees include many nested layout wrappers.
                let mut budget = 96;
                while let Some((node, depth, empty)) = stack.pop() {
                    if budget == 0 || start.elapsed().as_millis() > 250 || out.len() >= 512 {
                        break;
                    }
                    if depth >= 80 {
                        continue;
                    }
                    budget -= 1;
                    let Ok(items) = node
                        .BuildUpdatedCache(&cache)
                        .and_then(|n| n.GetCachedChildren())
                    else {
                        continue;
                    };
                    let mut branches = Vec::new();
                    for i in 0..items.Length().unwrap_or_default().min(1024) {
                        let Ok(item) = items.GetElement(i) else {
                            continue;
                        };
                        let r = local(item.CachedBoundingRectangle().unwrap_or_default(), ox, oy);
                        // Some UI frameworks publish grouping nodes with no bounds.
                        if r.w <= 0 || r.h <= 0 {
                            if empty < 2 && branches.len() < 6 {
                                branches.push((i64::MAX, item, empty + 1))
                            }
                            continue;
                        }
                        if y < r.y || y >= r.y.saturating_add(r.h) {
                            continue;
                        }
                        let role = item.CachedControlType().ok();
                        let hit = x >= r.x && x < r.x.saturating_add(r.w);
                        // Reuse already cached inline siblings when moving horizontally
                        // between prose, a link and trailing whitespace. Never descend
                        // into a sibling that does not contain the pointer.
                        if !hit
                            && (out.len() >= 128
                                || !matches!(
                                    role,
                                    Some(UIA_TextControlTypeId | UIA_HyperlinkControlTypeId)
                                ))
                        {
                            continue;
                        }
                        let control = matches!(
                            role,
                            Some(
                                UIA_ButtonControlTypeId
                                    | UIA_EditControlTypeId
                                    | UIA_ImageControlTypeId
                                    | UIA_ListItemControlTypeId
                                    | UIA_MenuItemControlTypeId
                                    | UIA_TabItemControlTypeId
                                    | UIA_TreeItemControlTypeId
                                    | UIA_DataItemControlTypeId
                                    | UIA_ComboBoxControlTypeId
                                    | UIA_CheckBoxControlTypeId
                                    | UIA_HyperlinkControlTypeId
                                    | UIA_RadioButtonControlTypeId
                                    | UIA_HeaderItemControlTypeId
                                    | UIA_SplitButtonControlTypeId
                                    | UIA_ThumbControlTypeId
                                    | UIA_SpinnerControlTypeId
                            )
                        );
                        let label = role == Some(UIA_TextControlTypeId);
                        let area = r.w as i64 * r.h as i64;
                        if let Some(v) = out.iter_mut().find(|v| v.rect == r) {
                            v.control |= control;
                            v.label |= label;
                        } else {
                            out.push(Element {
                                rect: r,
                                control,
                                label,
                            });
                        }
                        if hit {
                            branches.push((area, item, 0));
                        }
                    }
                    // Explore overlapping siblings too, narrowest first.
                    branches.sort_by_key(|v| v.0);
                    for (_, child, skipped) in branches.into_iter().take(10).rev() {
                        stack.push((child, depth + 1, skipped));
                    }
                }
                Ok(())
            })();
            CoUninitialize();
        }
        out
    }
}

#[cfg(windows)]
pub fn restore_focus(scene: &Scene, overlay: isize) {
    use windows::Win32::{Foundation::HWND, UI::WindowsAndMessaging::*};
    unsafe {
        let previous = HWND(scene.foreground as _);
        if GetForegroundWindow().0 as isize == overlay && IsWindowVisible(previous).as_bool() {
            let _ = SetForegroundWindow(previous);
        }
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    // Invoked by tests/native-capture.cjs against its own temporary Edge profile.
    #[test]
    #[ignore]
    fn browser_geometry() {
        use windows::{
            core::w,
            Win32::{
                Foundation::{HWND, POINT},
                Graphics::Gdi::ClientToScreen,
                UI::WindowsAndMessaging::*,
            },
        };
        #[link(name = "user32")]
        extern "system" {
            fn SetThreadDpiAwarenessContext(ctx: isize) -> isize;
        }
        let pid: u32 = std::env::var("ASKNOW_TEST_PID").unwrap().parse().unwrap();
        let points: Vec<(i32, i32)> =
            serde_json::from_str(&std::env::var("ASKNOW_POINTS").unwrap()).unwrap();
        let old = unsafe { SetThreadDpiAwarenessContext(-4) };
        let mut scene = Scene::default();
        native::collect(&mut scene, -32000, -32000, true);
        let window = scene
            .windows
            .iter()
            .filter(|w| w.pid == pid)
            .max_by_key(|w| w.rect.w * w.rect.h)
            .unwrap();
        let mut origin = POINT::default();
        unsafe {
            let child = FindWindowExW(
                HWND(window.handle as _),
                None,
                w!("Chrome_RenderWidgetHostHWND"),
                None,
            )
            .unwrap();
            assert!(ClientToScreen(child, &mut origin).as_bool());
        }
        for (x, y) in points {
            let start = std::time::Instant::now();
            let result = native::inspect(window.handle, pid, x, y, origin.x, origin.y);
            println!(
                "HIT {} {}",
                start.elapsed().as_millis(),
                serde_json::to_string(&result).unwrap()
            );
            std::thread::sleep(std::time::Duration::from_millis(90));
        }
        unsafe {
            SetThreadDpiAwarenessContext(old);
        }
    }

    #[test]
    fn inspect_nested_native_button_and_label() {
        use windows::{
            core::w,
            Win32::{
                Foundation::*, System::Threading::GetCurrentThreadId, UI::WindowsAndMessaging::*,
            },
        };
        // Keep a real Win32 provider pumping messages on a separate thread.
        // The fixture is outside the virtual desktop and never takes focus.
        let (tx, rx) = std::sync::mpsc::channel();
        let fixture = std::thread::spawn(move || unsafe {
            let x = GetSystemMetrics(SM_XVIRTUALSCREEN) - 1024;
            let y = GetSystemMetrics(SM_YVIRTUALSCREEN) - 1024;
            let root = CreateWindowExW(
                WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
                w!("STATIC"),
                w!(""),
                WS_POPUP | WS_VISIBLE,
                x,
                y,
                480,
                260,
                None,
                None,
                None,
                None,
            )
            .unwrap();
            let panel = CreateWindowExW(
                WS_EX_NOACTIVATE,
                w!("STATIC"),
                w!(""),
                WS_CHILD | WS_VISIBLE,
                40,
                20,
                340,
                180,
                root,
                None,
                None,
                None,
            )
            .unwrap();
            let button = CreateWindowExW(
                WS_EX_NOACTIVATE,
                w!("BUTTON"),
                w!("OK"),
                WS_CHILD | WS_VISIBLE,
                32,
                40,
                80,
                30,
                panel,
                None,
                None,
                None,
            )
            .unwrap();
            let mut bounds = RECT::default();
            GetWindowRect(button, &mut bounds).unwrap();
            let label = CreateWindowExW(
                WS_EX_NOACTIVATE,
                w!("STATIC"),
                w!("按住 Alt"),
                WS_CHILD | WS_VISIBLE,
                32,
                92,
                87,
                33,
                panel,
                None,
                None,
                None,
            )
            .unwrap();
            let mut text_bounds = RECT::default();
            GetWindowRect(label, &mut text_bounds).unwrap();
            tx.send((GetCurrentThreadId(), root.0 as isize, bounds, text_bounds))
                .unwrap();
            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
                DispatchMessageW(&msg);
            }
            DestroyWindow(root).unwrap();
        });
        let (tid, root, bounds, text_bounds) = rx.recv().unwrap();
        let pid = std::process::id();
        let (ox, oy) = (bounds.left - 100, bounds.top - 100);
        let hits = native::inspect(root, pid, 110, 110, ox, oy);
        let outside = native::inspect(root, pid, 90, 90, ox, oy);
        let text = Rect {
            x: text_bounds.left - ox,
            y: text_bounds.top - oy,
            w: text_bounds.right - text_bounds.left,
            h: text_bounds.bottom - text_bounds.top,
        };
        let labels = native::inspect(root, pid, text.x + 10, text.y + 10, ox, oy);
        unsafe { PostThreadMessageW(tid, WM_QUIT, WPARAM(0), LPARAM(0)).unwrap() };
        fixture.join().unwrap();
        let expected = Rect {
            x: 100,
            y: 100,
            w: bounds.right - bounds.left,
            h: bounds.bottom - bounds.top,
        };
        assert!(
            hits.iter().any(|e| e.control && e.rect == expected),
            "expected {expected:?}, got {}",
            serde_json::to_string(&hits).unwrap()
        );
        assert!(!outside.iter().any(|e| e.rect == expected));
        assert!(
            labels.iter().any(|e| e.label && e.rect == text),
            "expected {text:?}, got {}",
            serde_json::to_string(&labels).unwrap()
        );
        assert!(!serde_json::to_string(&labels).unwrap().contains("按住"));
    }

    #[test]
    fn capture_geometry_only() {
        let mut scene = Scene::default();
        native::collect(&mut scene, -1024, -300, true);
        let encoded = serde_json::to_string(&scene).unwrap();
        assert!(
            !encoded.contains("handle")
                && !encoded.contains("foreground")
                && !encoded.contains("pid")
        );
        assert!(scene.windows.iter().all(|w| w.rect.w > 0 && w.rect.h > 0));
        assert!(scene.windows.len() <= 256);
    }
    #[test]
    fn disabled_skips_enumeration() {
        let mut scene = Scene::default();
        native::collect(&mut scene, 0, 0, false);
        assert!(scene.windows.is_empty());
    }
}
