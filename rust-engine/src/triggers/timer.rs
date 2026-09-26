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

pub struct TimerListener {
    bindings: Vec<TimerBinding>,
    thread_handle: Option<thread::JoinHandle<()>>,
    running: Arc<AtomicBool>,
}

impl TimerListener {
    pub fn new() -> Self {
        Self {
            bindings: Vec::new(),
            thread_handle: None,
            running: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn add_binding(&mut self, binding: TimerBinding) {
        self.bindings.push(binding);
    }

    pub fn remove_bindings_for_macro(&mut self, macro_id: &str) {
        self.bindings.retain(|b| b.macro_id != macro_id);
    }

    pub fn start(&mut self, event_sender: Sender<TimerEvent>) {
        if self.running.load(Ordering::SeqCst) {
            return;
        }
        self.running.store(true, Ordering::SeqCst);

        let bindings = self.bindings.clone();
        let running = self.running.clone();

        let handle = thread::spawn(move || {
            timer_loop(bindings, event_sender, running);
        });

        self.thread_handle = Some(handle);
        eprintln!("[Triggers] Timer listener started ({} bindings)", self.bindings.len());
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

/// Get current local time as (day_of_week 0=Sun, hour, minute)
fn current_local_time() -> (u8, u32, u32) {
    #[cfg(windows)]
    {
        use std::mem::MaybeUninit;
        let mut st = MaybeUninit::<winapi::um::minwinbase::SYSTEMTIME>::uninit();
        unsafe { winapi::um::sysinfoapi::GetLocalTime(st.as_mut_ptr()); }
        let st = unsafe { st.assume_init() };
        (st.wDayOfWeek as u8, st.wHour as u32, st.wMinute as u32)
    }
    #[cfg(not(windows))]
    {
        (0, 0, 0) // fallback
    }
}

fn timer_loop(
    bindings: Vec<TimerBinding>,
    event_sender: Sender<TimerEvent>,
    running: Arc<AtomicBool>,
) {
    // Track state per binding
    let mut last_fired_instant: Vec<Instant> = vec![Instant::now(); bindings.len()];
    let mut fired_once: Vec<bool> = vec![false; bindings.len()];
    // For schedule mode: track the last date string we fired on to avoid double-fire
    let mut last_fired_date: Vec<String> = vec![String::new(); bindings.len()];

    while running.load(Ordering::SeqCst) {
        let now = Instant::now();

        for (i, binding) in bindings.iter().enumerate() {
            match &binding.mode {
                TimerMode::Interval { interval_ms, repeat } => {
                    if !repeat && fired_once[i] {
                        continue;
                    }
                    let elapsed = now.duration_since(last_fired_instant[i]);
                    if elapsed >= Duration::from_millis(*interval_ms) {
                        eprintln!("[Triggers] Timer fired: macro={} interval={}ms", binding.macro_id, interval_ms);
                        let _ = event_sender.send(TimerEvent {
                            macro_id: binding.macro_id.clone(),
                            trigger_id: binding.trigger_id.clone(),
                        });
                        last_fired_instant[i] = now;
                        fired_once[i] = true;
                    }
                }
                TimerMode::Schedule { time, days } => {
                    if let Some((target_h, target_m)) = parse_time(time) {
                        let (dow, cur_h, cur_m) = current_local_time();
                        if days.contains(&dow) && cur_h == target_h && cur_m == target_m {
                            // Build a date key to avoid firing multiple times in the same minute
                            let date_key = format!("{}-{}-{}", dow, cur_h, cur_m);
                            if last_fired_date[i] != date_key {
                                eprintln!("[Triggers] Schedule fired: macro={} time={} dow={}", binding.macro_id, time, dow);
                                let _ = event_sender.send(TimerEvent {
                                    macro_id: binding.macro_id.clone(),
                                    trigger_id: binding.trigger_id.clone(),
                                });
                                last_fired_date[i] = date_key;
                            }
                        }
                    }
                }
            }
        }

        thread::sleep(Duration::from_millis(500));
    }
}

impl Drop for TimerListener {
    fn drop(&mut self) {
        self.stop();
    }
}
