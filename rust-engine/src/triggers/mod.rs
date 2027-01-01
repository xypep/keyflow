mod bindings;
#[cfg(windows)]
pub mod message_thread;
pub mod hotkey;
pub mod typed_string;
pub mod app_focus;
pub mod timer;
pub mod file_watch;
pub mod window_watch;
pub mod clipboard_watch;
#[cfg(windows)]
pub mod telegram;
pub mod manager;

pub use manager::TriggerManager;
