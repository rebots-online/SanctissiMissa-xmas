//! §L.61.2: the application notices that its page has ended and reopens it once.
//!
//! Linux desktop only (§L.61.3). When WebKitGTK reports that the page's process
//! has ended, the window is reloaded and the page is told to show one line (P1).
//! A second ending within 60 seconds only changes the window title (T1), so an
//! application whose page ends on every start cannot loop.
//!
//! On every other platform `watch` does nothing, so the rule itself is unused there.
#![cfg_attr(not(target_os = "linux"), allow(dead_code))]

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// T1 (§L.61.4).
pub const T1: &str = "SanctissiMissa stopped. Please close it and open it again.";

/// Reopening is tried again only after this long since the last one.
const REOPEN_INTERVAL: Duration = Duration::from_secs(60);

#[derive(Default)]
pub struct PageWatch {
    last_reopen: Mutex<Option<Instant>>,
    notice: AtomicBool,
}

/// Closed set (§L.61.2).
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Decision {
    Reopen,
    TitleOnly,
}

/// `since_last` is the time since the last reopening, or `None` when there was none.
pub fn decide(since_last: Option<Duration>) -> Decision {
    match since_last {
        Some(elapsed) if elapsed < REOPEN_INTERVAL => Decision::TitleOnly,
        _ => Decision::Reopen,
    }
}

#[cfg(target_os = "linux")]
pub fn watch(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    use tauri::Manager;
    use webkit2gtk::WebViewExt;

    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    let handle = window.clone();
    window.with_webview(move |webview| {
        webview.inner().connect_web_process_terminated(move |_, _| {
            let state = handle.state::<PageWatch>();
            let mut last = state
                .last_reopen
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            match decide(last.map(|at| at.elapsed())) {
                Decision::Reopen => {
                    *last = Some(Instant::now());
                    state.notice.store(true, Ordering::SeqCst);
                    let _ = handle.reload();
                }
                Decision::TitleOnly => {
                    let _ = handle.set_title(T1);
                }
            }
        });
    })?;
    Ok(())
}

#[cfg(not(target_os = "linux"))]
pub fn watch(_app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    Ok(())
}

/// True once after a reopening, so the page shows its line once.
#[tauri::command]
pub fn page_restart_notice(state: tauri::State<'_, PageWatch>) -> bool {
    state.notice.swap(false, Ordering::SeqCst)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reopens_the_first_time_and_after_a_minute() {
        assert_eq!(decide(None), Decision::Reopen);
        assert_eq!(decide(Some(Duration::from_secs(60))), Decision::Reopen);
    }

    #[test]
    fn only_changes_the_title_within_a_minute() {
        assert_eq!(decide(Some(Duration::from_secs(59))), Decision::TitleOnly);
    }
}
