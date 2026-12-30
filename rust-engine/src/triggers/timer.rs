use super::bindings::{impl_binding, SharedBindings};
use std::collections::HashMap;
use std::sync::mpsc::Sender;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::{Duration, Instant};

/// Timer trigger mode
#[derive(Debug, Clone)]
pub enum TimerMode {
    /// Fire at regular intervals
    Interval { interval_ms: u64, repeat: bool },
    /// Fire at a specific time of day on specific days
    Schedule { time: String, days: Vec<u8> }, // time = "HH:MM", days = 0-6 (Sun-Sat)
}

/// Timer trigger binding
#[derive(Debug, Clone)]
pub struct TimerBinding {
    pub macro_id: String,
    pub trigger_id: String,
    pub mode: TimerMode,
}

/// Event sent when a timer fires
#[derive(Debug, Clone)]
pub struct TimerEvent {
    pub macro_id: String,
    pub trigger_id: String,
}

impl_binding!(TimerBinding);

pub struct TimerListener {
    bindings: SharedBindings<TimerBinding>,
    thread_handle: Option<thread::JoinHandle<()>>,
    running: Arc<AtomicBool>,
}

impl TimerListener {
    pub fn new() -> Self {
        Self {
            bindings: SharedBindings::new(),
            thread_handle: None,
            running: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn bindings(&self) -> &SharedBindings<TimerBinding> {
        &self.bindings
    }

    pub fn start(&mut self, event_sender: Sender<TimerEvent>) {
        self.start_with(event_sender, Duration::from_millis(500));
    }

    fn start_with(&mut self, event_sender: Sender<TimerEvent>, tick: Duration) {
        if self.running.swap(true, Ordering::SeqCst) {
            return;
        }

        let bindings = self.bindings.clone();
        let running = self.running.clone();
        self.thread_handle = Some(thread::spawn(move || {
            timer_loop(bindings, event_sender, running, tick);
        }));
        eprintln!("[Triggers] Timer listener started");
    }

    pub fn stop(&mut self) {
        self.running.store(false, Ordering::SeqCst);
        if let Some(handle) = self.thread_handle.take() {
            let _ = handle.join();
        }
        eprintln!("[Triggers] Timer listener stopped");
    }
}

/// Parse "HH:MM" into (hour, minute)
fn parse_time(time_str: &str) -> Option<(u32, u32)> {
    let parts: Vec<&str> = time_str.split(':').collect();
    if parts.len() == 2 {
        let h = parts[0].parse::<u32>().ok()?;
        let m = parts[1].parse::<u32>().ok()?;
        if h < 24 && m < 60 { return Some((h, m)); }
    }
    None
}

/// Local wall clock, to the minute. day_of_week: 0 = Sunday
#[derive(Debug, Clone, Copy, PartialEq)]
struct LocalTime {
    year: u16,
    month: u16,
    day: u16,
    day_of_week: u8,
    hour: u32,
    minute: u32,
}

fn current_local_time() -> LocalTime {
    #[cfg(windows)]
    {
        use std::mem::MaybeUninit;
        let mut st = MaybeUninit::<winapi::um::minwinbase::SYSTEMTIME>::uninit();
        unsafe { winapi::um::sysinfoapi::GetLocalTime(st.as_mut_ptr()); }
        let st = unsafe { st.assume_init() };
        LocalTime {
            year: st.wYear,
            month: st.wMonth,
            day: st.wDay,
            day_of_week: st.wDayOfWeek as u8,
            hour: st.wHour as u32,
            minute: st.wMinute as u32,
        }
    }
    #[cfg(not(windows))]
    {
        LocalTime { year: 0, month: 0, day: 0, day_of_week: 0, hour: 0, minute: 0 } // fallback
    }
}

/// What the timer thread remembers about one binding.
struct TimerState {
    last_fired: Instant,
    fired_once: bool,
    /// Minute of the last scheduled start, so it fires only once in it
    last_schedule: Option<LocalTime>,
}

fn timer_loop(
    bindings: SharedBindings<TimerBinding>,
    event_sender: Sender<TimerEvent>,
    running: Arc<AtomicBool>,
    tick: Duration,
) {
    let mut states: HashMap<u64, TimerState> = HashMap::new();

    while running.load(Ordering::SeqCst) {
        let entries = bindings.snapshot();
        states.retain(|key, _| entries.iter().any(|e| e.key == *key));
        let now = current_local_time();

        for entry in entries {
            let state = states.entry(entry.key).or_insert(TimerState {
                last_fired: entry.added,
                fired_once: false,
                last_schedule: None,
            });
            let binding = entry.binding;
            if is_due(&binding.mode, state, now) {
                eprintln!("[Triggers] Timer fired: macro={}", binding.macro_id);
                let _ = event_sender.send(TimerEvent {
                    macro_id: binding.macro_id,
                    trigger_id: binding.trigger_id,
                });
            }
        }

        thread::sleep(tick);
    }
}

/// Decide whether a timer fires now, and remember it if so.
fn is_due(mode: &TimerMode, state: &mut TimerState, now: LocalTime) -> bool {
    match mode {
        TimerMode::Interval { interval_ms, repeat } => {
            let due = (*repeat || !state.fired_once)
                && state.last_fired.elapsed() >= Duration::from_millis(*interval_ms);
            if due {
                state.last_fired = Instant::now();
                state.fired_once = true;
            }
            due
        }
        TimerMode::Schedule { time, days } => {
            let due = parse_time(time) == Some((now.hour, now.minute))
                && days.contains(&now.day_of_week)
                && state.last_schedule != Some(now);
            if due {
                state.last_schedule = Some(now);
            }
            due
        }
    }
}

impl Drop for TimerListener {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    fn interval(macro_id: &str, interval_ms: u64, repeat: bool) -> TimerBinding {
        TimerBinding {
            macro_id: macro_id.into(),
            trigger_id: "t".into(),
            mode: TimerMode::Interval { interval_ms, repeat },
        }
    }

    #[test]
    fn binding_added_after_start_fires_until_removed() {
        let (tx, rx) = mpsc::channel();
        let mut listener = TimerListener::new();
        listener.start_with(tx, Duration::from_millis(5));
        listener.bindings().add(interval("m", 20, true));
        for _ in 0..3 {
            assert_eq!(rx.recv_timeout(Duration::from_secs(10)).unwrap().macro_id, "m");
        }
        listener.bindings().remove("m", None);
        thread::sleep(Duration::from_millis(50));
        while rx.try_recv().is_ok() {}
        assert!(rx.recv_timeout(Duration::from_millis(200)).is_err());
    }

    #[test]
    fn single_timer_fires_once_and_again_after_a_change() {
        let (tx, rx) = mpsc::channel();
        let mut listener = TimerListener::new();
        listener.start_with(tx, Duration::from_millis(5));
        for _ in 0..2 {
            listener.bindings().add(interval("m", 10, false));
            assert!(rx.recv_timeout(Duration::from_secs(10)).is_ok());
            assert!(rx.recv_timeout(Duration::from_millis(100)).is_err());
        }
    }

    #[test]
    fn schedule_fires_once_per_day() {
        let mode = TimerMode::Schedule { time: "09:05".into(), days: vec![1, 2] };
        let mut state = TimerState { last_fired: Instant::now(), fired_once: false, last_schedule: None };
        let monday = LocalTime { year: 2026, month: 6, day: 1, day_of_week: 1, hour: 9, minute: 5 };
        assert!(!is_due(&mode, &mut state, LocalTime { minute: 4, ..monday }));
        assert!(is_due(&mode, &mut state, monday));
        assert!(!is_due(&mode, &mut state, monday));
        assert!(is_due(&mode, &mut state, LocalTime { day: 8, ..monday }), "same weekday, next week");
        assert!(!is_due(&mode, &mut state, LocalTime { day: 3, day_of_week: 3, ..monday }));
    }

    #[test]
    fn times() {
        assert_eq!(parse_time("9:05"), Some((9, 5)));
        assert_eq!(parse_time("24:00"), None);
        assert_eq!(parse_time("abc"), None);
    }
}
