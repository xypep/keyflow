use std::sync::mpsc::Sender;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::collections::HashMap;
use std::path::PathBuf;
use std::time::{Duration, SystemTime};

/// File watch trigger binding
#[derive(Debug, Clone)]
pub struct FileWatchBinding {
    pub macro_id: String,
    pub trigger_id: String,
    pub path: String,               // File or folder path
    pub watch_type: FileWatchType,
}

#[derive(Debug, Clone, PartialEq)]
pub enum FileWatchType {
    Created,
    Modified,
    Deleted,
    Any,
}

impl FileWatchType {
    pub fn from_str(s: &str) -> Self {
        match s.to_lowercase().as_str() {
            "created" => FileWatchType::Created,
            "modified" => FileWatchType::Modified,
            "deleted" => FileWatchType::Deleted,
            _ => FileWatchType::Any,
        }
    }
}

/// Event sent when a file change is detected
#[derive(Debug, Clone)]
pub struct FileWatchEvent {
    pub macro_id: String,
    pub trigger_id: String,
    pub change_type: String,
    pub file_path: String,
}

pub struct FileWatchListener {
    bindings: Vec<FileWatchBinding>,
    thread_handle: Option<thread::JoinHandle<()>>,
    running: Arc<AtomicBool>,
}

impl FileWatchListener {
    pub fn new() -> Self {
        Self {
            bindings: Vec::new(),
            thread_handle: None,
            running: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn add_binding(&mut self, binding: FileWatchBinding) {
        self.bindings.push(binding);
    }

    pub fn remove_bindings_for_macro(&mut self, macro_id: &str) {
        self.bindings.retain(|b| b.macro_id != macro_id);
    }

    pub fn start(&mut self, event_sender: Sender<FileWatchEvent>) {
        if self.running.load(Ordering::SeqCst) {
            return;
        }
        self.running.store(true, Ordering::SeqCst);

        let bindings = self.bindings.clone();
        let running = self.running.clone();

        let handle = thread::spawn(move || {
            file_watch_loop(bindings, event_sender, running);
        });

        self.thread_handle = Some(handle);
        eprintln!("[Triggers] File watch listener started ({} bindings)", self.bindings.len());
    }

    pub fn stop(&mut self) {
        self.running.store(false, Ordering::SeqCst);
        if let Some(handle) = self.thread_handle.take() {
            let _ = handle.join();
        }
        eprintln!("[Triggers] File watch listener stopped");
    }
}

/// Simple polling-based file watcher
fn file_watch_loop(
    bindings: Vec<FileWatchBinding>,
    event_sender: Sender<FileWatchEvent>,
    running: Arc<AtomicBool>,
) {
    // Track known files and their modification times
    let mut known_state: HashMap<String, HashMap<PathBuf, Option<SystemTime>>> = HashMap::new();

    // Initialize state
    for binding in &bindings {
        let state = scan_path(&binding.path);
        known_state.insert(format!("{}:{}", binding.macro_id, binding.trigger_id), state);
    }

    while running.load(Ordering::SeqCst) {
        for binding in &bindings {
            let key = format!("{}:{}", binding.macro_id, binding.trigger_id);
            let new_state = scan_path(&binding.path);
            let old_state = known_state.get(&key).cloned().unwrap_or_default();

            // Check for new files (created)
            if binding.watch_type == FileWatchType::Created || binding.watch_type == FileWatchType::Any {
                for path in new_state.keys() {
                    if !old_state.contains_key(path) {
                        eprintln!("[Triggers] File created: {:?}", path);
                        let _ = event_sender.send(FileWatchEvent {
                            macro_id: binding.macro_id.clone(),
                            trigger_id: binding.trigger_id.clone(),
                            change_type: "created".to_string(),
                            file_path: path.to_string_lossy().to_string(),
                        });
                    }
                }
            }

            // Check for deleted files
            if binding.watch_type == FileWatchType::Deleted || binding.watch_type == FileWatchType::Any {
                for path in old_state.keys() {
                    if !new_state.contains_key(path) {
                        eprintln!("[Triggers] File deleted: {:?}", path);
                        let _ = event_sender.send(FileWatchEvent {
                            macro_id: binding.macro_id.clone(),
                            trigger_id: binding.trigger_id.clone(),
                            change_type: "deleted".to_string(),
                            file_path: path.to_string_lossy().to_string(),
                        });
                    }
                }
            }

            // Check for modified files
            if binding.watch_type == FileWatchType::Modified || binding.watch_type == FileWatchType::Any {
                for (path, new_time) in &new_state {
                    if let Some(old_time) = old_state.get(path) {
                        if new_time != old_time {
                            eprintln!("[Triggers] File modified: {:?}", path);
                            let _ = event_sender.send(FileWatchEvent {
                                macro_id: binding.macro_id.clone(),
                                trigger_id: binding.trigger_id.clone(),
                                change_type: "modified".to_string(),
                                file_path: path.to_string_lossy().to_string(),
                            });
                        }
                    }
                }
            }

            known_state.insert(key, new_state);
        }

        thread::sleep(Duration::from_secs(1));
    }
}

fn scan_path(path: &str) -> HashMap<PathBuf, Option<SystemTime>> {
    let mut result = HashMap::new();
    let p = PathBuf::from(path);

    if p.is_file() {
        let mtime = std::fs::metadata(&p).ok().and_then(|m| m.modified().ok());
        result.insert(p, mtime);
    } else if p.is_dir() {
        if let Ok(entries) = std::fs::read_dir(&p) {
            for entry in entries.flatten() {
                let entry_path = entry.path();
                let mtime = entry.metadata().ok().and_then(|m| m.modified().ok());
                result.insert(entry_path, mtime);
            }
        }
    }

    result
}

impl Drop for FileWatchListener {
    fn drop(&mut self) {
        self.stop();
    }
}
