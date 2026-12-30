pub mod held;
pub mod keyboard;
pub mod mouse;

use std::sync::{Mutex, MutexGuard};

static INPUT_LOCK: Mutex<()> = Mutex::new(());

/// Macros run in parallel, so one key combination or click must not be mixed
/// with the input of another macro (e.g. Ctrl held here, a letter typed there).
fn exclusive() -> MutexGuard<'static, ()> {
    INPUT_LOCK.lock().unwrap_or_else(|e| e.into_inner())
}
