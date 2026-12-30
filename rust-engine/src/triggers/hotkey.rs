use std::collections::HashMap;
use std::sync::mpsc::Sender;
use std::thread;

#[cfg(windows)]
use winapi::um::winuser::{RegisterHotKey, UnregisterHotKey, MSG};
#[cfg(windows)]
use winapi::um::errhandlingapi::GetLastError;
#[cfg(windows)]
use winapi::shared::winerror::ERROR_HOTKEY_ALREADY_REGISTERED;

// Values from winuser.h, written out so that this file also builds elsewhere
const MOD_ALT: u32 = 0x0001;
const MOD_CONTROL: u32 = 0x0002;
const MOD_SHIFT: u32 = 0x0004;
const MOD_WIN: u32 = 0x0008;
const MOD_NOREPEAT: u32 = 0x4000;

/// A registered global hotkey
#[derive(Debug, Clone)]
pub struct HotkeyBinding {
    pub id: i32,
    pub macro_id: String,
    pub trigger_id: String,
    pub key: String,
    pub modifiers: Vec<String>,
}

/// Event sent when a hotkey is pressed
#[derive(Debug, Clone)]
pub struct HotkeyEvent {
    pub macro_id: String,
    pub trigger_id: String,
}

/// Maps modifier strings to Win32 flags
fn modifier_flags(modifiers: &[String]) -> u32 {
    let mut flags: u32 = MOD_NOREPEAT;
    for m in modifiers {
        match m.to_lowercase().as_str() {
            "ctrl" | "control" => flags |= MOD_CONTROL,
            "alt" => flags |= MOD_ALT,
            "shift" => flags |= MOD_SHIFT,
            "win" | "super" | "meta" => flags |= MOD_WIN,
            _ => {}
        }
    }
    flags
}

/// Parse a key name to a virtual key code
fn parse_vk(key: &str) -> Option<u32> {
    let upper = key.to_uppercase();
    match upper.as_str() {
        // Letters
        s if s.len() == 1 && s.as_bytes()[0].is_ascii_uppercase() => Some(s.as_bytes()[0] as u32),
        // Digits
        s if s.len() == 1 && s.as_bytes()[0].is_ascii_digit() => Some(s.as_bytes()[0] as u32),
        // Function keys
        "F1" => Some(0x70), "F2" => Some(0x71), "F3" => Some(0x72), "F4" => Some(0x73),
        "F5" => Some(0x74), "F6" => Some(0x75), "F7" => Some(0x76), "F8" => Some(0x77),
        "F9" => Some(0x78), "F10" => Some(0x79), "F11" => Some(0x7A), "F12" => Some(0x7B),
        // Special keys
        "SPACE" | " " => Some(0x20),
        "ENTER" | "RETURN" => Some(0x0D),
        "TAB" => Some(0x09),
        "ESCAPE" | "ESC" => Some(0x1B),
        "BACKSPACE" | "BACK" => Some(0x08),
        "DELETE" | "DEL" => Some(0x2E),
        "INSERT" | "INS" => Some(0x2D),
        "HOME" => Some(0x24),
        "END" => Some(0x23),
        "PAGEUP" | "PGUP" => Some(0x21),
        "PAGEDOWN" | "PGDN" => Some(0x22),
        "UP" => Some(0x26),
        "DOWN" => Some(0x28),
        "LEFT" => Some(0x25),
        "RIGHT" => Some(0x27),
        "PRINTSCREEN" | "PRTSC" => Some(0x2C),
        "PAUSE" => Some(0x13),
        "SCROLLLOCK" => Some(0x91),
        "NUMLOCK" => Some(0x90),
        "CAPSLOCK" => Some(0x14),
        // Numpad
        "NUMPAD0" => Some(0x60), "NUMPAD1" => Some(0x61), "NUMPAD2" => Some(0x62),
        "NUMPAD3" => Some(0x63), "NUMPAD4" => Some(0x64), "NUMPAD5" => Some(0x65),
        "NUMPAD6" => Some(0x66), "NUMPAD7" => Some(0x67), "NUMPAD8" => Some(0x68),
        "NUMPAD9" => Some(0x69),
        // OEM keys
        ";" | "SEMICOLON" => Some(0xBA),
        "=" | "EQUALS" | "PLUS" => Some(0xBB),
        "," | "COMMA" => Some(0xBC),
        "-" | "MINUS" => Some(0xBD),
        "." | "PERIOD" => Some(0xBE),
        "/" | "SLASH" => Some(0xBF),
        "`" | "BACKTICK" => Some(0xC0),
        "[" | "LBRACKET" => Some(0xDB),
        "\\" | "BACKSLASH" => Some(0xDC),
        "]" | "RBRACKET" => Some(0xDD),
        "'" | "QUOTE" => Some(0xDE),
        _ => None,
    }
}

pub struct HotkeyListener {
    next_id: i32,
    bindings: HashMap<i32, HotkeyBinding>,
    thread_handle: Option<thread::JoinHandle<()>>,
    sender: Option<Sender<HotkeyCommand>>,
}

enum HotkeyCommand {
    /// id, modifiers, vk, binding, answer from the thread
    Register(i32, u32, u32, HotkeyBinding, Sender<Result<(), String>>),
    Unregister(i32),
    Stop,
}

impl HotkeyListener {
    pub fn new() -> Self {
        Self {
            next_id: 1,
            bindings: HashMap::new(),
            thread_handle: None,
            sender: None,
        }
    }

    /// Start the hotkey listener thread. Returns a receiver for hotkey events.
    pub fn start(&mut self, event_sender: Sender<HotkeyEvent>) {
        let (cmd_tx, cmd_rx) = std::sync::mpsc::channel::<HotkeyCommand>();
        self.sender = Some(cmd_tx);

        // We need a clone of bindings that the thread can use for lookups
        let bindings_for_thread = self.bindings.clone();

        let handle = thread::spawn(move || {
            #[cfg(windows)]
            hotkey_message_loop(cmd_rx, event_sender, bindings_for_thread);
        });

        self.thread_handle = Some(handle);
        eprintln!("[Triggers] Hotkey listener thread started");
    }

    /// Register a global hotkey
    pub fn register(
        &mut self,
        macro_id: &str,
        trigger_id: &str,
        key: &str,
        modifiers: &[String],
    ) -> Result<i32, String> {
        let vk = parse_vk(key).ok_or_else(|| format!("Unknown key: {}", key))?;
        let mod_flags = modifier_flags(modifiers);

        let id = self.next_id;
        self.next_id += 1;

        let binding = HotkeyBinding {
            id,
            macro_id: macro_id.to_string(),
            trigger_id: trigger_id.to_string(),
            key: key.to_string(),
            modifiers: modifiers.to_vec(),
        };

        // The listener thread owns the hotkeys, wait for its answer
        let sender = self.sender.as_ref().ok_or("Hotkey listener is not running")?;
        let (reply_tx, reply_rx) = std::sync::mpsc::channel();
        sender.send(HotkeyCommand::Register(id, mod_flags, vk, binding.clone(), reply_tx))
            .map_err(|_| "Hotkey listener has stopped")?;
        reply_rx.recv_timeout(std::time::Duration::from_secs(5))
            .map_err(|_| "Hotkey listener does not answer")??;
        self.bindings.insert(id, binding);

        eprintln!("[Triggers] Registered hotkey id={} key={} mods={:?}", id, key, modifiers);
        Ok(id)
    }

    /// Unregister a hotkey by its id
    pub fn unregister(&mut self, id: i32) -> Result<(), String> {
        if self.bindings.remove(&id).is_none() {
            return Err(format!("Hotkey id={} not found", id));
        }

        if let Some(ref sender) = self.sender {
            let _ = sender.send(HotkeyCommand::Unregister(id));
        } else {
            #[cfg(windows)]
            unsafe {
                UnregisterHotKey(std::ptr::null_mut(), id);
            }
        }

        eprintln!("[Triggers] Unregistered hotkey id={}", id);
        Ok(())
    }

    /// Unregister the hotkeys of a macro, or only that of one trigger
    pub fn unregister_for_macro(&mut self, macro_id: &str, trigger_id: Option<&str>) {
        let ids: Vec<i32> = self.bindings.iter()
            .filter(|(_, b)| b.macro_id == macro_id && trigger_id.map_or(true, |t| t == b.trigger_id))
            .map(|(id, _)| *id)
            .collect();
        for id in ids {
            let _ = self.unregister(id);
        }
    }

    pub fn unregister_all(&mut self) {
        let ids: Vec<i32> = self.bindings.keys().copied().collect();
        for id in ids {
            let _ = self.unregister(id);
        }
    }

    /// Stop the listener thread
    pub fn stop(&mut self) {
        if let Some(ref sender) = self.sender {
            let _ = sender.send(HotkeyCommand::Stop);
        }
        if let Some(handle) = self.thread_handle.take() {
            let _ = handle.join();
        }
        // Unregister all remaining hotkeys
        let ids: Vec<i32> = self.bindings.keys().cloned().collect();
        for id in ids {
            #[cfg(windows)]
            unsafe {
                UnregisterHotKey(std::ptr::null_mut(), id);
            }
            self.bindings.remove(&id);
        }
        eprintln!("[Triggers] Hotkey listener stopped");
    }
}

/// Message loop that listens for hotkey events on Windows
#[cfg(windows)]
fn hotkey_message_loop(
    cmd_rx: std::sync::mpsc::Receiver<HotkeyCommand>,
    event_sender: Sender<HotkeyEvent>,
    mut bindings: HashMap<i32, HotkeyBinding>,
) {
    use std::time::Duration;

    loop {
        // Check for commands (non-blocking)
        while let Ok(cmd) = cmd_rx.try_recv() {
            match cmd {
                HotkeyCommand::Register(id, modifiers, vk, binding, reply) => {
                    let ok = unsafe { RegisterHotKey(std::ptr::null_mut(), id, modifiers, vk) } != 0;
                    let result = if ok {
                        // Insert binding into thread-local map so WM_HOTKEY can look it up
                        bindings.insert(id, binding);
                        Ok(())
                    } else {
                        Err(match unsafe { GetLastError() } {
                            ERROR_HOTKEY_ALREADY_REGISTERED => "The key combination is already in use".to_string(),
                            code => format!("Windows does not accept the hotkey (error {})", code),
                        })
                    };
                    let _ = reply.send(result);
                }
                HotkeyCommand::Unregister(id) => unsafe {
                    UnregisterHotKey(std::ptr::null_mut(), id);
                    bindings.remove(&id);
                },
                HotkeyCommand::Stop => {
                    // Unregister all before exiting
                    for (id, _) in &bindings {
                        unsafe { UnregisterHotKey(std::ptr::null_mut(), *id); }
                    }
                    return;
                }
            }
        }

        // Check for hotkey messages (non-blocking via PeekMessage)
        unsafe {
            use winapi::um::winuser::{PeekMessageW, PM_REMOVE, WM_HOTKEY};
            let mut msg: MSG = std::mem::zeroed();
            while PeekMessageW(&mut msg, std::ptr::null_mut(), WM_HOTKEY, WM_HOTKEY, PM_REMOVE) != 0 {
                let hotkey_id = msg.wParam as i32;
                if let Some(binding) = bindings.get(&hotkey_id) {
                    eprintln!("[Triggers] Hotkey pressed: id={} macro={}", hotkey_id, binding.macro_id);
                    let _ = event_sender.send(HotkeyEvent {
                        macro_id: binding.macro_id.clone(),
                        trigger_id: binding.trigger_id.clone(),
                    });
                }
            }
        }

        // Sleep briefly to avoid busy-waiting
        thread::sleep(Duration::from_millis(10));
    }
}

impl Drop for HotkeyListener {
    fn drop(&mut self) {
        self.stop();
    }
}
