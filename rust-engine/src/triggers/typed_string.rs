use super::bindings::{impl_binding, SharedBindings};
use std::sync::mpsc::Sender;

#[cfg(windows)]
use super::message_thread::MessageThread;

/// A typed string trigger binding
#[derive(Debug, Clone)]
pub struct TypedStringBinding {
    pub macro_id: String,
    pub trigger_id: String,
    pub trigger_string: String,
    pub case_sensitive: bool,
}

/// Event sent when a typed string is detected
#[derive(Debug, Clone)]
pub struct TypedStringEvent {
    pub macro_id: String,
    pub trigger_id: String,
}

impl_binding!(TypedStringBinding);

/// What a key press means for the text typed so far.
#[derive(Debug, Clone, PartialEq)]
enum TypedKey {
    Text(String),
    Backspace,
    /// The cursor left the text: Enter, Escape, Tab, arrow keys, shortcuts
    Reset,
    /// Shift and other keys without text
    Ignore,
}

/// The last characters typed, compared with the triggers after each key.
struct TypedBuffer {
    text: String,
    bindings: SharedBindings<TypedStringBinding>,
    sender: Sender<TypedStringEvent>,
}

impl TypedBuffer {
    const MAX_CHARS: usize = 200;

    fn new(bindings: SharedBindings<TypedStringBinding>, sender: Sender<TypedStringEvent>) -> Self {
        TypedBuffer { text: String::new(), bindings, sender }
    }

    fn handle(&mut self, key: TypedKey) {
        match key {
            TypedKey::Ignore => {}
            TypedKey::Reset => self.text.clear(),
            TypedKey::Backspace => { self.text.pop(); }
            TypedKey::Text(typed) => {
                self.text.push_str(&typed);
                let excess = self.text.chars().count().saturating_sub(Self::MAX_CHARS);
                if excess > 0 {
                    self.text = self.text.chars().skip(excess).collect();
                }
                self.fire_matches();
            }
        }
    }

    fn fire_matches(&mut self) {
        let lower = self.text.to_lowercase();
        let mut matched = false;
        for entry in self.bindings.snapshot() {
            let binding = entry.binding;
            let hit = !binding.trigger_string.is_empty() && if binding.case_sensitive {
                self.text.ends_with(&binding.trigger_string)
            } else {
                lower.ends_with(&binding.trigger_string.to_lowercase())
            };
            if hit {
                eprintln!("[Triggers] Typed string matched: macro={}", binding.macro_id);
                let _ = self.sender.send(TypedStringEvent {
                    macro_id: binding.macro_id,
                    trigger_id: binding.trigger_id,
                });
                matched = true;
            }
        }
        if matched {
            self.text.clear();
        }
    }
}

pub struct TypedStringListener {
    bindings: SharedBindings<TypedStringBinding>,
    #[cfg(windows)]
    thread: Option<MessageThread>,
}

impl TypedStringListener {
    pub fn new() -> Self {
        Self {
            bindings: SharedBindings::new(),
            #[cfg(windows)]
            thread: None,
        }
    }

    pub fn bindings(&self) -> &SharedBindings<TypedStringBinding> {
        &self.bindings
    }

    pub fn start(&mut self, event_sender: Sender<TypedStringEvent>) {
        #[cfg(windows)]
        if self.thread.is_none() {
            let buffer = TypedBuffer::new(self.bindings.clone(), event_sender);
            match MessageThread::spawn("typed-string", move |messages| hook::run(buffer, messages)) {
                Ok(thread) => self.thread = Some(thread),
                Err(e) => eprintln!("[Triggers] Could not start typed string listener: {}", e),
            }
        }
        #[cfg(not(windows))]
        let _ = event_sender;
        eprintln!("[Triggers] Typed string listener started");
    }

    pub fn stop(&mut self) {
        #[cfg(windows)]
        if let Some(thread) = self.thread.take() {
            thread.stop();
        }
        eprintln!("[Triggers] Typed string listener stopped");
    }
}

impl Drop for TypedStringListener {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(windows)]
mod hook {
    use super::{TypedBuffer, TypedKey};
    use crate::triggers::message_thread::Messages;
    use std::cell::RefCell;
    use winapi::shared::minwindef::{HKL, LPARAM, LRESULT, WPARAM};
    use winapi::um::winuser::{
        CallNextHookEx, GetAsyncKeyState, GetForegroundWindow, GetKeyState, GetKeyboardLayout,
        GetWindowThreadProcessId, SetWindowsHookExW, ToUnicodeEx, UnhookWindowsHookEx, HC_ACTION,
        KBDLLHOOKSTRUCT, VK_BACK, VK_CAPITAL, VK_CONTROL, VK_DOWN, VK_ESCAPE, VK_LWIN, VK_MENU,
        VK_PACKET, VK_PRIOR, VK_RETURN, VK_RWIN, VK_SHIFT, VK_TAB, WH_KEYBOARD_LL, WM_KEYDOWN,
        WM_SYSKEYDOWN,
    };

    thread_local! {
        static BUFFER: RefCell<Option<TypedBuffer>> = const { RefCell::new(None) };
    }

    pub(super) fn run(buffer: TypedBuffer, messages: Messages) {
        BUFFER.with(|b| *b.borrow_mut() = Some(buffer));
        unsafe {
            let hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(hook_proc), std::ptr::null_mut(), 0);
            if hook.is_null() {
                eprintln!("[Triggers] Failed to set keyboard hook for typed strings");
                return;
            }
            while messages.next().is_some() {}
            UnhookWindowsHookEx(hook);
        }
        BUFFER.with(|b| *b.borrow_mut() = None);
    }

    unsafe extern "system" fn hook_proc(code: i32, w_param: WPARAM, l_param: LPARAM) -> LRESULT {
        if code == HC_ACTION && (w_param as u32 == WM_KEYDOWN || w_param as u32 == WM_SYSKEYDOWN) {
            let kb = &*(l_param as *const KBDLLHOOKSTRUCT);
            // The layout belongs to the window that gets the key
            let thread = GetWindowThreadProcessId(GetForegroundWindow(), std::ptr::null_mut());
            let key = classify(kb.vkCode, kb.scanCode, Modifiers::current(), GetKeyboardLayout(thread));
            BUFFER.with(|b| {
                if let Some(buffer) = b.borrow_mut().as_mut() {
                    buffer.handle(key);
                }
            });
        }
        CallNextHookEx(std::ptr::null_mut(), code, w_param, l_param)
    }

    #[derive(Debug, Clone, Copy, Default)]
    pub(super) struct Modifiers {
        pub shift: bool,
        pub ctrl: bool,
        pub alt: bool,
        pub win: bool,
        pub caps_lock: bool,
    }

    impl Modifiers {
        unsafe fn current() -> Self {
            let down = |vk: i32| GetAsyncKeyState(vk) < 0;
            Modifiers {
                shift: down(VK_SHIFT),
                ctrl: down(VK_CONTROL),
                alt: down(VK_MENU),
                win: down(VK_LWIN) || down(VK_RWIN),
                caps_lock: GetKeyState(VK_CAPITAL) & 1 != 0,
            }
        }
    }

    /// What the key types in the given keyboard layout.
    pub(super) fn classify(vk: u32, scan: u32, mods: Modifiers, layout: HKL) -> TypedKey {
        const CAPS_LOCK_DOWN: i32 = 1;
        // Keep the state of dead keys (^, ´) for the app that gets the key
        const DO_NOT_CHANGE_STATE: u32 = 1 << 2;

        match vk as i32 {
            VK_BACK => return TypedKey::Backspace,
            VK_RETURN | VK_ESCAPE | VK_TAB => return TypedKey::Reset,
            // Page keys, End, Home, arrow keys
            VK_PRIOR..=VK_DOWN => return TypedKey::Reset,
            // Text that programs type, ours included. Reacting to it would let
            // a macro start itself again
            VK_PACKET => return TypedKey::Ignore,
            _ => {}
        }
        let mut state = [0u8; 256];
        state[VK_SHIFT as usize] = if mods.shift { 0x80 } else { 0 };
        state[VK_CAPITAL as usize] = if mods.caps_lock { CAPS_LOCK_DOWN as u8 } else { 0 };
        // Ctrl+Alt is AltGr and types characters like @ or €
        if mods.ctrl && mods.alt {
            state[VK_CONTROL as usize] = 0x80;
            state[VK_MENU as usize] = 0x80;
        }
        let mut buf = [0u16; 8];
        let len = unsafe {
            ToUnicodeEx(vk, scan, state.as_ptr(), buf.as_mut_ptr(), buf.len() as i32, DO_NOT_CHANGE_STATE, layout)
        };
        let text: String = String::from_utf16_lossy(&buf[..len.clamp(0, buf.len() as i32) as usize])
            .chars().filter(|c| !c.is_control()).collect();
        if text.is_empty() {
            TypedKey::Ignore
        } else if mods.win || mods.ctrl != mods.alt {
            // A shortcut such as Ctrl+V
            TypedKey::Reset
        } else {
            TypedKey::Text(text)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::{self, Receiver};

    fn binding(macro_id: &str, trigger: &str, case_sensitive: bool) -> TypedStringBinding {
        TypedStringBinding {
            macro_id: macro_id.into(),
            trigger_id: "t".into(),
            trigger_string: trigger.into(),
            case_sensitive,
        }
    }

    fn buffer() -> (TypedBuffer, Receiver<TypedStringEvent>) {
        let (tx, rx) = mpsc::channel();
        (TypedBuffer::new(SharedBindings::new(), tx), rx)
    }

    fn type_text(buffer: &mut TypedBuffer, text: &str) {
        for c in text.chars() {
            buffer.handle(TypedKey::Text(c.to_string()));
        }
    }

    fn fired(rx: &Receiver<TypedStringEvent>) -> Vec<String> {
        rx.try_iter().map(|e| e.macro_id).collect()
    }

    #[test]
    fn binding_added_after_start_fires_until_removed() {
        let (mut buffer, rx) = buffer();
        // The manager and the hook thread share this list
        let bindings = buffer.bindings.clone();
        type_text(&mut buffer, "xx");
        bindings.add(binding("m", ";sig", false));
        type_text(&mut buffer, "a;sig");
        assert_eq!(fired(&rx), ["m"]);
        bindings.remove("m", None);
        type_text(&mut buffer, "a;sig");
        assert!(fired(&rx).is_empty());
    }

    #[test]
    fn case_and_shift_characters() {
        let (mut buffer, rx) = buffer();
        buffer.bindings.add(binding("exact", "MfG!", true));
        buffer.bindings.add(binding("any", "Grüße", false));
        type_text(&mut buffer, "mfg!");
        assert!(fired(&rx).is_empty());
        type_text(&mut buffer, "MfG!");
        assert_eq!(fired(&rx), ["exact"]);
        type_text(&mut buffer, "GRÜßE");
        assert_eq!(fired(&rx), ["any"]);
    }

    #[test]
    fn backspace_and_reset() {
        let (mut buffer, rx) = buffer();
        buffer.bindings.add(binding("m", "abc", true));
        type_text(&mut buffer, "abx");
        buffer.handle(TypedKey::Backspace);
        buffer.handle(TypedKey::Ignore);
        type_text(&mut buffer, "c");
        assert_eq!(fired(&rx), ["m"]);
        type_text(&mut buffer, "ab");
        buffer.handle(TypedKey::Reset);
        type_text(&mut buffer, "c");
        assert!(fired(&rx).is_empty());
    }

    #[test]
    fn long_text_and_empty_trigger() {
        let (mut buffer, rx) = buffer();
        buffer.bindings.add(binding("empty", "", false));
        buffer.bindings.add(binding("m", "ende", true));
        type_text(&mut buffer, &"ä€".repeat(500));
        assert_eq!(buffer.text.chars().count(), TypedBuffer::MAX_CHARS);
        type_text(&mut buffer, "ende");
        assert_eq!(fired(&rx), ["m"]);
    }

    #[cfg(windows)]
    #[test]
    fn keys_depend_on_shift_and_layout() {
        if !crate::test_desktop::available() {
            return;
        }
        use super::hook::{classify, Modifiers};
        use winapi::um::winuser::{LoadKeyboardLayoutW, KLF_NOTELLSHELL};

        let load = |id: &str| unsafe {
            let id: Vec<u16> = id.encode_utf16().chain([0]).collect();
            LoadKeyboardLayoutW(id.as_ptr(), KLF_NOTELLSHELL)
        };
        let german = load("00000407");
        let us = load("00000409");
        assert!(!german.is_null() && !us.is_null());

        let none = Modifiers::default();
        let shift = Modifiers { shift: true, ..none };
        let ctrl = Modifiers { ctrl: true, ..none };
        let altgr = Modifiers { ctrl: true, alt: true, ..none };
        let caps = Modifiers { caps_lock: true, ..none };
        let text = |s: &str| TypedKey::Text(s.to_string());

        for (vk, mods, layout, expected) in [
            (0x41, none, german, text("a")),
            (0x41, shift, german, text("A")),
            (0x41, caps, german, text("A")),
            (0x32, shift, german, text("\"")),
            (0x32, shift, us, text("@")),
            (0xBA, none, german, text("ü")),
            (0xBA, shift, german, text("Ü")),
            (0xBA, none, us, text(";")),
            (0x51, altgr, german, text("@")),
            (0x45, altgr, german, text("€")),
            (0x56, ctrl, german, TypedKey::Reset),
            (0x08, none, german, TypedKey::Backspace),
            (0x0D, none, german, TypedKey::Reset),
            (0x25, none, german, TypedKey::Reset),
            (0x10, none, german, TypedKey::Ignore),
        ] {
            assert_eq!(classify(vk, 0, mods, layout), expected, "vk {vk:#x} {mods:?}");
        }
    }
}
