//! Remembers which keys and mouse buttons the engine is holding down, so an
//! aborted macro and the emergency stop can let go of them.

use super::{keyboard, mouse::{self, MouseButton}};
use std::sync::Mutex;
use std::thread::{self, ThreadId};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HeldInput {
    Key(u16),
    Button(MouseButton),
}

struct HeldSet(Vec<(HeldInput, ThreadId)>);

impl HeldSet {
    fn note(&mut self, input: HeldInput, down: bool) {
        self.0.retain(|(held, _)| *held != input);
        if down {
            self.0.push((input, thread::current().id()));
        }
    }

    /// Remove and return held inputs, last pressed first.
    fn take(&mut self, owner: Option<ThreadId>) -> Vec<HeldInput> {
        let (mut taken, kept): (Vec<_>, Vec<_>) = self.0.drain(..)
            .partition(|(_, by)| owner.is_none() || owner == Some(*by));
        self.0 = kept;
        taken.reverse();
        taken.into_iter().map(|(input, _)| input).collect()
    }
}

static HELD: Mutex<HeldSet> = Mutex::new(HeldSet(Vec::new()));

fn with_held<R>(f: impl FnOnce(&mut HeldSet) -> R) -> R {
    f(&mut HELD.lock().unwrap_or_else(|e| e.into_inner()))
}

/// Called by the input functions after each successful press or release.
pub(super) fn note(input: HeldInput, down: bool) {
    with_held(|held| held.note(input, down));
}

fn release(inputs: Vec<HeldInput>) -> usize {
    for input in &inputs {
        let result = match input {
            HeldInput::Key(vk) => keyboard::key_event(*vk, false),
            HeldInput::Button(button) => mouse::button_event(*button, false),
        };
        if let Err(e) = result {
            eprintln!("[Input] Could not release {:?}: {}", input, e);
        }
    }
    inputs.len()
}

/// Release what the current thread (one macro run) still holds.
pub fn release_current_thread() -> usize {
    let owner = thread::current().id();
    release(with_held(|held| held.take(Some(owner))))
}

/// Release everything, including what finished macros left pressed.
pub fn release_all() -> usize {
    release(with_held(|held| held.take(None)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn released_input_is_forgotten() {
        let mut held = HeldSet(Vec::new());
        held.note(HeldInput::Key(0x10), true);
        held.note(HeldInput::Button(MouseButton::Left), true);
        held.note(HeldInput::Key(0x10), false);
        assert_eq!(held.take(None), vec![HeldInput::Button(MouseButton::Left)]);
        assert!(held.take(None).is_empty());
    }

    #[test]
    fn last_pressed_is_released_first_and_repeats_count_once() {
        let mut held = HeldSet(Vec::new());
        held.note(HeldInput::Key(0x11), true);
        held.note(HeldInput::Key(0x41), true);
        held.note(HeldInput::Key(0x41), true);
        assert_eq!(held.take(None), vec![HeldInput::Key(0x41), HeldInput::Key(0x11)]);
    }

    #[test]
    fn a_run_only_releases_its_own_input() {
        let mut held = HeldSet(Vec::new());
        held.note(HeldInput::Key(0x41), true);
        let other = thread::spawn(|| thread::current().id()).join().unwrap();
        assert!(held.take(Some(other)).is_empty());
        assert_eq!(held.take(Some(thread::current().id())), vec![HeldInput::Key(0x41)]);
    }
}
